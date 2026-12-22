import type { Socket } from 'socket.io-client';
import { computeSha256Hex, type ValidatedFileEntry } from '../validation/fileValidator';
import {
  isRelayIceCandidate,
  STUN_ONLY_RTC_CONFIG,
  verifyDirectPeerConnection,
} from './iceConfig';
import {
  BUFFERED_AMOUNT_LOW_THRESHOLD,
  CHUNK_SIZE_BYTES,
  decodeBinaryChunk,
  encodeBinaryChunk,
  MAX_BUFFERED_AMOUNT,
  parseControlMessage,
  type TransferControlMessage,
  type TransferCustomerPayload,
} from './protocol';

export type TransferState =
  | 'waiting_for_shop'
  | 'connecting'
  | 'connected'
  | 'transferring'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface TransferProgress {
  state: TransferState;
  bytesTransferred: number;
  totalBytes: number;
  percent: number;
  currentFileIndex: number;
  totalFiles: number;
  currentFileName: string;
  message?: string;
}

export interface ReceivedFileResult {
  fileId: string;
  originalName: string;
  mimeType: string;
  size: number;
  checksum: string;
  blob: Blob;
}

export interface SignallingChannel {
  emit: (event: string, payload: unknown) => void;
  on: (event: string, handler: (...args: unknown[]) => void) => void;
  off: (event: string, handler: (...args: unknown[]) => void) => void;
}

export const createSocketSignallingChannel = (socket: Socket): SignallingChannel => ({
  emit: (event, payload) => socket.emit(event, payload),
  on: (event, handler) => socket.on(event, handler as (...args: unknown[]) => void),
  off: (event, handler) => socket.off(event, handler as (...args: unknown[]) => void),
});

const waitForChannelDrain = (dc: RTCDataChannel, timeoutMs = 20000): Promise<void> => {
  if (dc.bufferedAmount < MAX_BUFFERED_AMOUNT) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      dc.removeEventListener('bufferedamountlow', onLow);
      dc.removeEventListener('close', onClose);
      reject(new Error('DataChannel buffer drain timed out'));
    }, timeoutMs);

    const onLow = () => {
      clearTimeout(timer);
      dc.removeEventListener('close', onClose);
      resolve();
    };

    const onClose = () => {
      clearTimeout(timer);
      dc.removeEventListener('bufferedamountlow', onLow);
      reject(new Error('DataChannel closed while waiting for buffer drain'));
    };

    dc.addEventListener('bufferedamountlow', onLow, { once: true });
    dc.addEventListener('close', onClose, { once: true });
  });
};

export interface TransferCustomerOrderResult {
  orderId?: string;
  orderNumber?: string;
  trackingToken?: string;
}

export interface SenderTransferOptions {
  transferId: string;
  files: ValidatedFileEntry[];
  customer?: TransferCustomerPayload;
  signalling: SignallingChannel;
  onProgress: (progress: TransferProgress) => void;
  connectionTimeoutMs?: number;
}

export class WebRTCFileSender {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private aborted = false;
  private closed = false;
  private streamCompleted = false;
  private peerStarted = false;
  private pendingIceCandidates: RTCIceCandidateInit[] = [];
  private remoteDescriptionSet = false;
  private failHandler: ((errMessage: string, emitRemote?: boolean) => void) | null = null;
  private fileVerifiedResolvers = new Map<string, (res: { ok: boolean; reason?: string }) => void>();
  private ackResolvers = new Map<string, () => void>();
  private cleanupListeners: (() => void)[] = [];
  private readonly options: SenderTransferOptions;

  constructor(options: SenderTransferOptions) {
    this.options = options;
  }

  private emitProgress(partial: Partial<TransferProgress>, totalBytes: number) {
    this.options.onProgress({
      state: 'connecting',
      bytesTransferred: 0,
      totalBytes,
      percent: 0,
      currentFileIndex: 0,
      totalFiles: this.options.files.length,
      currentFileName: this.options.files[0]?.originalName || '',
      ...partial,
    });
  }

  async start(): Promise<TransferCustomerOrderResult | void> {
    const { transferId, files, signalling } = this.options;
    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    const timeoutMs = this.options.connectionTimeoutMs ?? 30000;

    this.emitProgress({ state: 'waiting_for_shop', message: 'Waiting for shop owner to accept...' }, totalBytes);

    return new Promise((resolve, reject) => {
      let settled = false;
      let connectionTimer: ReturnType<typeof setTimeout> | null = null;
      let finalizeTimer: ReturnType<typeof setTimeout> | null = null;

      const fail = (errMessage: string, emitRemote = true) => {
        if (settled) return;
        settled = true;
        this.failHandler = null;
        if (connectionTimer) clearTimeout(connectionTimer);
        if (finalizeTimer) clearTimeout(finalizeTimer);
        if (emitRemote && !this.aborted) {
          signalling.emit('transfer:failed', { transferId, reason: errMessage });
        }
        this.emitProgress(
          {
            state: this.aborted ? 'cancelled' : 'failed',
            message: errMessage,
          },
          totalBytes
        );
        this.destroy();
        reject(new Error(errMessage));
      };
      this.failHandler = fail;

      const succeed = (result?: TransferCustomerOrderResult) => {
        if (settled) return;
        settled = true;
        this.failHandler = null;
        if (connectionTimer) clearTimeout(connectionTimer);
        if (finalizeTimer) clearTimeout(finalizeTimer);
        this.emitProgress(
          {
            state: 'completed',
            bytesTransferred: totalBytes,
            percent: 100,
            currentFileIndex: files.length,
            message: 'All documents transferred and verified by shop.',
          },
          totalBytes
        );
        this.destroy();
        resolve(result);
      };

      const beginPeerConnection = async () => {
        if (this.aborted || settled || this.peerStarted) return;
        this.peerStarted = true;
        this.emitProgress(
          { state: 'connecting', message: 'Establishing direct peer-to-peer connection...' },
          totalBytes
        );

        const pc = new RTCPeerConnection(STUN_ONLY_RTC_CONFIG);
        this.pc = pc;

        const dc = pc.createDataChannel('printhub-files', { ordered: true });
        dc.binaryType = 'arraybuffer';
        dc.bufferedAmountLowThreshold = BUFFERED_AMOUNT_LOW_THRESHOLD;
        this.dc = dc;

        connectionTimer = setTimeout(() => {
          fail(
            'Could not establish a direct peer-to-peer connection (NAT or firewall blocked STUN connectivity). Please ensure both devices are on a compatible network and retry.'
          );
        }, timeoutMs);

        pc.onicecandidate = (event) => {
          if (!event.candidate) return;
          const json = event.candidate.toJSON();
          if (isRelayIceCandidate(json)) return;
          signalling.emit('webrtc:ice-candidate', { transferId, candidate: json });
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
            if (!this.streamCompleted) {
              fail('Direct peer connection was interrupted or closed by the network.');
            }
          }
        };

        dc.onerror = () => {
          if (!this.streamCompleted) {
            fail('DataChannel encountered a transmission error.');
          }
        };

        dc.onclose = () => {
          if (!settled && !this.aborted && !this.streamCompleted) {
            fail('Direct DataChannel closed before transfer completed.');
          }
        };

        dc.onmessage = (event) => {
          if (typeof event.data !== 'string') return;
          try {
            const msg = parseControlMessage(event.data);
            if (msg.type === 'chunk-ack') {
              const key = `${msg.fileId}:${msg.seq}`;
              const resolver = this.ackResolvers.get(key);
              if (resolver) {
                this.ackResolvers.delete(key);
                resolver();
              }
            } else if (msg.type === 'file-verified') {
              const resolver = this.fileVerifiedResolvers.get(msg.fileId);
              if (resolver) {
                this.fileVerifiedResolvers.delete(msg.fileId);
                resolver({ ok: msg.ok, reason: msg.reason });
              }
            } else if (msg.type === 'transfer-complete-ack') {
              succeed({
                orderId: msg.orderId,
                orderNumber: msg.orderNumber,
                trackingToken: msg.trackingToken,
              });
            } else if (msg.type === 'transfer-cancel') {
              this.aborted = true;
              fail(msg.reason || 'Transfer cancelled by shop', false);
            } else if (msg.type === 'transfer-error') {
              fail(msg.message || 'Shop reported transfer error', false);
            }
          } catch {
            // Ignore malformed control packets
          }
        };

        dc.onopen = async () => {
          if (connectionTimer) clearTimeout(connectionTimer);

          const check = await verifyDirectPeerConnection(pc);
          if (!check.direct) {
            fail('Relay connection rejected: direct peer-to-peer mode is required.');
            return;
          }

          this.emitProgress({ state: 'connected', message: 'Connected directly to shop!' }, totalBytes);
          signalling.emit('transfer:ready', { transferId });

          try {
            await this.streamAllFiles(dc, totalBytes);
            this.streamCompleted = true;
            this.emitProgress(
              {
                state: 'verifying',
                bytesTransferred: totalBytes,
                percent: 99,
                currentFileIndex: files.length,
                message: 'Finalizing order with shop...',
              },
              totalBytes
            );
            finalizeTimer = setTimeout(() => {
              fail('Shop verification timed out before order confirmation.', false);
            }, 15000);
          } catch (err) {
            fail(err instanceof Error ? err.message : 'Transfer interrupted');
          }
        };

        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          signalling.emit('webrtc:offer', {
            transferId,
            sdp: { type: offer.type, sdp: offer.sdp || '' },
          });
        } catch (err) {
          fail(err instanceof Error ? err.message : 'Failed to create WebRTC offer');
        }
      };

      const onAccept = () => {
        beginPeerConnection();
      };

      const onReject = (payload: unknown) => {
        const data = (payload || {}) as { reason?: string };
        fail(data.reason || 'Shop owner declined the transfer request.', false);
      };

      const onAnswer = async (payload: unknown) => {
        const data = (payload || {}) as { sdp?: RTCSessionDescriptionInit };
        if (!this.pc || !data.sdp) return;
        try {
          await this.pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          this.remoteDescriptionSet = true;
          for (const candidate of this.pendingIceCandidates) {
            await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
          }
          this.pendingIceCandidates = [];
        } catch (err) {
          fail(err instanceof Error ? err.message : 'Failed to apply remote SDP answer');
        }
      };

      const onIceCandidate = async (payload: unknown) => {
        const data = (payload || {}) as { candidate?: RTCIceCandidateInit };
        if (!data.candidate || isRelayIceCandidate(data.candidate)) return;
        if (!this.pc || !this.remoteDescriptionSet) {
          this.pendingIceCandidates.push(data.candidate);
          return;
        }
        try {
          await this.pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch {
          // Non-fatal candidate race
        }
      };

      const onCompleted = (payload: unknown) => {
        const data = (payload || {}) as TransferCustomerOrderResult;
        succeed({
          orderId: data.orderId,
          orderNumber: data.orderNumber,
          trackingToken: data.trackingToken,
        });
      };

      const onCancelled = (payload: unknown) => {
        const data = (payload || {}) as { reason?: string };
        this.aborted = true;
        fail(data.reason || 'Transfer was cancelled.', false);
      };

      const onFailed = (payload: unknown) => {
        const data = (payload || {}) as { reason?: string };
        fail(data.reason || 'Transfer failed.', false);
      };

      signalling.on('transfer:accept', onAccept);
      signalling.on('transfer:reject', onReject);
      signalling.on('webrtc:answer', onAnswer);
      signalling.on('webrtc:ice-candidate', onIceCandidate);
      signalling.on('transfer:completed', onCompleted);
      signalling.on('transfer:cancelled', onCancelled);
      signalling.on('transfer:failed', onFailed);

      this.cleanupListeners.push(() => {
        signalling.off('transfer:accept', onAccept);
        signalling.off('transfer:reject', onReject);
        signalling.off('webrtc:answer', onAnswer);
        signalling.off('webrtc:ice-candidate', onIceCandidate);
        signalling.off('transfer:completed', onCompleted);
        signalling.off('transfer:cancelled', onCancelled);
        signalling.off('transfer:failed', onFailed);
      });

      // Ask the server to replay `transfer:accept` if the shop already accepted
      // before our listeners were registered (e.g. during socket connect).
      signalling.emit('transfer:sync', { transferId });
    });
  }

  private async streamAllFiles(dc: RTCDataChannel, totalBytes: number): Promise<void> {
    const { transferId, files } = this.options;
    let sentTotal = 0;

    const sendControl = async (msg: TransferControlMessage) => {
      if (this.aborted || this.closed) throw new Error('Transfer cancelled');
      await waitForChannelDrain(dc);
      dc.send(JSON.stringify(msg));
    };

    await sendControl({
      type: 'transfer-start',
      transferId,
      totalFiles: files.length,
      totalBytes,
      customer: this.options.customer,
    });

    for (let fileIdx = 0; fileIdx < files.length; fileIdx += 1) {
      if (this.aborted) throw new Error('Transfer cancelled');
      const entry = files[fileIdx];
      const totalChunks = Math.ceil(entry.size / CHUNK_SIZE_BYTES);

      await sendControl({
        type: 'file-meta',
        transferId,
        fileId: entry.fileId,
        originalName: entry.originalName,
        mimeType: entry.canonicalMimeType,
        fileSize: entry.size,
        totalChunks,
        checksum: entry.checksum,
      });

      for (let seq = 0; seq < totalChunks; seq += 1) {
        if (this.aborted) throw new Error('Transfer cancelled');
        const start = seq * CHUNK_SIZE_BYTES;
        const end = Math.min(entry.size, start + CHUNK_SIZE_BYTES);
        const sliceBuffer = await entry.file.slice(start, end).arrayBuffer();
        const payload = new Uint8Array(sliceBuffer);

        const frame = encodeBinaryChunk(
          { transferId, fileId: entry.fileId, seq, size: payload.byteLength },
          payload
        );

        await waitForChannelDrain(dc);
        const shouldWaitAck = (seq + 1) % 8 === 0 || seq === totalChunks - 1;
        const ackPromise = shouldWaitAck ? this.waitForAck(entry.fileId, seq) : null;
        dc.send(frame);

        if (ackPromise) {
          await ackPromise;
        }

        sentTotal += payload.byteLength;
        const percent = totalBytes > 0 ? Math.min(99, Math.round((sentTotal / totalBytes) * 100)) : 99;
        this.emitProgress(
          {
            state: 'transferring',
            bytesTransferred: sentTotal,
            percent,
            currentFileIndex: fileIdx + 1,
            currentFileName: entry.originalName,
            message: `Sending ${entry.originalName} (${fileIdx + 1}/${files.length})`,
          },
          totalBytes
        );
      }

      this.emitProgress(
        {
          state: 'verifying',
          bytesTransferred: sentTotal,
          percent: 99,
          currentFileIndex: fileIdx + 1,
          currentFileName: entry.originalName,
          message: `Verifying checksum for ${entry.originalName}...`,
        },
        totalBytes
      );

      await sendControl({
        type: 'file-complete',
        transferId,
        fileId: entry.fileId,
        checksum: entry.checksum,
      });

      const verification = await this.waitForFileVerification(entry.fileId);
      if (!verification.ok) {
        throw new Error(verification.reason || `Integrity check failed for ${entry.originalName}`);
      }
    }

    await sendControl({
      type: 'transfer-complete',
      transferId,
    });
  }

  private waitForAck(fileId: string, seq: number, timeoutMs = 20000): Promise<void> {
    const key = `${fileId}:${seq}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.ackResolvers.delete(key);
        reject(new Error(`Timed out waiting for chunk ACK (${seq})`));
      }, timeoutMs);

      this.ackResolvers.set(key, () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  private waitForFileVerification(
    fileId: string,
    timeoutMs = 30000
  ): Promise<{ ok: boolean; reason?: string }> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.fileVerifiedResolvers.delete(fileId);
        reject(new Error('Timed out waiting for shop SHA-256 verification'));
      }, timeoutMs);

      this.fileVerifiedResolvers.set(fileId, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
    });
  }

  cancel(reason = 'Cancelled by customer') {
    this.aborted = true;
    try {
      if (this.dc && this.dc.readyState === 'open') {
        this.dc.send(
          JSON.stringify({
            type: 'transfer-cancel',
            transferId: this.options.transferId,
            reason,
          })
        );
      }
    } catch {
      // Ignore send failure during cancel
    }
    this.options.signalling.emit('transfer:cancelled', {
      transferId: this.options.transferId,
      reason,
    });
    if (this.failHandler) {
      this.failHandler(reason, false);
    } else {
      this.destroy();
    }
  }

  destroy() {
    if (this.closed) return;
    this.closed = true;
    for (const cleanup of this.cleanupListeners) cleanup();
    this.cleanupListeners = [];
    this.ackResolvers.clear();
    this.fileVerifiedResolvers.clear();
    try {
      this.dc?.close();
    } catch {
      // Ignore
    }
    try {
      this.pc?.close();
    } catch {
      // Ignore
    }
    this.dc = null;
    this.pc = null;
  }
}

export interface ReceiverTransferOptions {
  transferId: string;
  signalling: SignallingChannel;
  onProgress: (progress: TransferProgress) => void;
  onFilesVerified: (
    files: ReceivedFileResult[],
    customer?: TransferCustomerPayload
  ) => Promise<TransferCustomerOrderResult | void>;
  onError?: (error: Error) => void;
}

interface IncomingFileBuffer {
  meta: Extract<TransferControlMessage, { type: 'file-meta' }>;
  chunks: Uint8Array[];
  expectedSeq: number;
  receivedBytes: number;
}

export class WebRTCFileReceiver {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private closed = false;
  private remoteDescriptionSet = false;
  private pendingIceCandidates: RTCIceCandidateInit[] = [];
  private cleanupListeners: (() => void)[] = [];
  private activeFile: IncomingFileBuffer | null = null;
  private completedFiles: ReceivedFileResult[] = [];
  private receivedCustomer: TransferCustomerPayload | undefined = undefined;
  private totalExpectedBytes = 0;
  private totalExpectedFiles = 0;
  private totalReceivedBytes = 0;
  private readonly options: ReceiverTransferOptions;

  constructor(options: ReceiverTransferOptions) {
    this.options = options;
  }

  start(): void {
    const { transferId, signalling, onProgress } = this.options;
    const pc = new RTCPeerConnection(STUN_ONLY_RTC_CONFIG);
    this.pc = pc;

    onProgress({
      state: 'connecting',
      bytesTransferred: 0,
      totalBytes: 0,
      percent: 0,
      currentFileIndex: 0,
      totalFiles: 0,
      currentFileName: '',
      message: 'Negotiating direct WebRTC connection...',
    });

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      const json = event.candidate.toJSON();
      if (isRelayIceCandidate(json)) return;
      signalling.emit('webrtc:ice-candidate', { transferId, candidate: json });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        if (!this.closed) {
          this.handleFailure('Direct peer connection dropped before completion.');
        }
      }
    };

    pc.ondatachannel = (event) => {
      const dc = event.channel;
      dc.binaryType = 'arraybuffer';
      this.dc = dc;

      dc.onopen = async () => {
        const check = await verifyDirectPeerConnection(pc);
        if (!check.direct) {
          this.handleFailure('Relay connection rejected: direct peer-to-peer mode required.');
          return;
        }
        onProgress({
          state: 'connected',
          bytesTransferred: 0,
          totalBytes: this.totalExpectedBytes,
          percent: 0,
          currentFileIndex: 0,
          totalFiles: this.totalExpectedFiles,
          currentFileName: '',
          message: 'Direct DataChannel open. Receiving documents...',
        });
      };

      dc.onmessage = async (msgEvent) => {
        try {
          if (typeof msgEvent.data === 'string') {
            await this.handleControlMessage(parseControlMessage(msgEvent.data));
          } else if (msgEvent.data instanceof ArrayBuffer) {
            this.handleBinaryFrame(msgEvent.data);
          } else if (msgEvent.data instanceof Blob) {
            const ab = await msgEvent.data.arrayBuffer();
            this.handleBinaryFrame(ab);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Invalid transfer frame';
          this.sendControl({ type: 'transfer-error', transferId, message: msg });
          this.handleFailure(msg);
        }
      };

      dc.onerror = () => {
        if (!this.closed) {
          this.handleFailure('DataChannel error during document reception');
        }
      };
    };

    const onOffer = async (payload: unknown) => {
      const data = (payload || {}) as { transferId?: string; sdp?: RTCSessionDescriptionInit };
      if (data.transferId !== transferId || !data.sdp) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        this.remoteDescriptionSet = true;
        for (const candidate of this.pendingIceCandidates) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
        this.pendingIceCandidates = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        signalling.emit('webrtc:answer', {
          transferId,
          sdp: { type: answer.type, sdp: answer.sdp || '' },
        });
      } catch (err) {
        this.handleFailure(err instanceof Error ? err.message : 'Failed to handle WebRTC offer');
      }
    };

    const onIceCandidate = async (payload: unknown) => {
      const data = (payload || {}) as { transferId?: string; candidate?: RTCIceCandidateInit };
      if (data.transferId !== transferId || !data.candidate) return;
      if (isRelayIceCandidate(data.candidate)) return;
      if (!this.remoteDescriptionSet) {
        this.pendingIceCandidates.push(data.candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
      } catch {
        // Ignore non-fatal candidate mismatch
      }
    };

    const onCancelled = (payload: unknown) => {
      const data = (payload || {}) as { transferId?: string; reason?: string };
      if (data.transferId !== transferId) return;
      this.options.onProgress({
        state: 'cancelled',
        bytesTransferred: this.totalReceivedBytes,
        totalBytes: this.totalExpectedBytes,
        percent: 0,
        currentFileIndex: this.completedFiles.length,
        totalFiles: this.totalExpectedFiles,
        currentFileName: '',
        message: data.reason || 'Transfer cancelled',
      });
      this.destroy();
    };

    signalling.on('webrtc:offer', onOffer);
    signalling.on('webrtc:ice-candidate', onIceCandidate);
    signalling.on('transfer:cancelled', onCancelled);

    this.cleanupListeners.push(() => {
      signalling.off('webrtc:offer', onOffer);
      signalling.off('webrtc:ice-candidate', onIceCandidate);
      signalling.off('transfer:cancelled', onCancelled);
    });
  }

  private sendControl(msg: TransferControlMessage) {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(msg));
    }
  }

  private handleBinaryFrame(buffer: ArrayBuffer) {
    const { header, payload } = decodeBinaryChunk(buffer);
    if (!this.activeFile || this.activeFile.meta.fileId !== header.fileId) {
      throw new Error(`Unexpected chunk for file ${header.fileId}`);
    }
    if (header.seq !== this.activeFile.expectedSeq) {
      throw new Error(
        `Out-of-order chunk for ${this.activeFile.meta.originalName}: expected ${this.activeFile.expectedSeq}, got ${header.seq}`
      );
    }

    this.activeFile.chunks.push(new Uint8Array(payload));
    this.activeFile.expectedSeq += 1;
    this.activeFile.receivedBytes += payload.byteLength;
    this.totalReceivedBytes += payload.byteLength;

    if (
      this.activeFile.expectedSeq % 8 === 0 ||
      this.activeFile.expectedSeq === this.activeFile.meta.totalChunks
    ) {
      this.sendControl({
        type: 'chunk-ack',
        transferId: this.options.transferId,
        fileId: header.fileId,
        seq: header.seq,
      });
    }

    const percent =
      this.totalExpectedBytes > 0
        ? Math.min(99, Math.round((this.totalReceivedBytes / this.totalExpectedBytes) * 100))
        : 99;

    this.options.onProgress({
      state: 'transferring',
      bytesTransferred: this.totalReceivedBytes,
      totalBytes: this.totalExpectedBytes,
      percent,
      currentFileIndex: this.completedFiles.length + 1,
      totalFiles: this.totalExpectedFiles,
      currentFileName: this.activeFile.meta.originalName,
      message: `Receiving ${this.activeFile.meta.originalName}...`,
    });
  }

  private async handleControlMessage(msg: TransferControlMessage) {
    const { transferId } = this.options;

    switch (msg.type) {
      case 'transfer-start': {
        this.totalExpectedFiles = msg.totalFiles;
        this.totalExpectedBytes = msg.totalBytes;
        this.receivedCustomer = msg.customer;
        this.completedFiles = [];
        this.totalReceivedBytes = 0;
        break;
      }
      case 'file-meta': {
        this.activeFile = {
          meta: msg,
          chunks: [],
          expectedSeq: 0,
          receivedBytes: 0,
        };
        break;
      }
      case 'file-complete': {
        if (!this.activeFile || this.activeFile.meta.fileId !== msg.fileId) {
          throw new Error('File completion mismatch');
        }

        const { meta, chunks, receivedBytes } = this.activeFile;
        this.options.onProgress({
          state: 'verifying',
          bytesTransferred: this.totalReceivedBytes,
          totalBytes: this.totalExpectedBytes,
          percent: 99,
          currentFileIndex: this.completedFiles.length + 1,
          totalFiles: this.totalExpectedFiles,
          currentFileName: meta.originalName,
          message: `Verifying integrity of ${meta.originalName}...`,
        });

        if (receivedBytes !== meta.fileSize) {
          const reason = `Size mismatch for ${meta.originalName}: expected ${meta.fileSize}, received ${receivedBytes}`;
          this.sendControl({ type: 'file-verified', transferId, fileId: meta.fileId, ok: false, reason });
          throw new Error(reason);
        }

        const blob = new Blob(chunks as BlobPart[], { type: meta.mimeType });
        const computedChecksum = await computeSha256Hex(blob);
        if (computedChecksum !== meta.checksum) {
          const reason = `SHA-256 checksum mismatch for ${meta.originalName}`;
          this.sendControl({ type: 'file-verified', transferId, fileId: meta.fileId, ok: false, reason });
          throw new Error(reason);
        }

        this.completedFiles.push({
          fileId: meta.fileId,
          originalName: meta.originalName,
          mimeType: meta.mimeType,
          size: meta.fileSize,
          checksum: computedChecksum,
          blob,
        });
        this.activeFile = null;

        this.sendControl({ type: 'file-verified', transferId, fileId: meta.fileId, ok: true });
        break;
      }
      case 'transfer-complete': {
        const result = await this.options.onFilesVerified(
          this.completedFiles,
          this.receivedCustomer
        );
        this.sendControl({
          type: 'transfer-complete-ack',
          transferId,
          orderId: result?.orderId,
          orderNumber: result?.orderNumber,
          trackingToken: result?.trackingToken,
        });
        this.options.onProgress({
          state: 'completed',
          bytesTransferred: this.totalExpectedBytes,
          totalBytes: this.totalExpectedBytes,
          percent: 100,
          currentFileIndex: this.totalExpectedFiles,
          totalFiles: this.totalExpectedFiles,
          currentFileName: '',
          message: 'Documents verified and saved locally.',
        });
        // Give DataChannel & Socket.IO frames time to flush to the sender before closing
        setTimeout(() => {
          this.destroy();
        }, 1500);
        break;
      }
      case 'transfer-cancel': {
        this.options.onProgress({
          state: 'cancelled',
          bytesTransferred: this.totalReceivedBytes,
          totalBytes: this.totalExpectedBytes,
          percent: 0,
          currentFileIndex: this.completedFiles.length,
          totalFiles: this.totalExpectedFiles,
          currentFileName: '',
          message: msg.reason || 'Transfer cancelled by customer',
        });
        this.destroy();
        break;
      }
      default:
        break;
    }
  }

  private handleFailure(reason: string) {
    this.options.signalling.emit('transfer:failed', {
      transferId: this.options.transferId,
      reason,
    });
    this.options.onProgress({
      state: 'failed',
      bytesTransferred: this.totalReceivedBytes,
      totalBytes: this.totalExpectedBytes,
      percent: 0,
      currentFileIndex: this.completedFiles.length,
      totalFiles: this.totalExpectedFiles,
      currentFileName: '',
      message: reason,
    });
    this.options.onError?.(new Error(reason));
    this.destroy();
  }

  destroy() {
    if (this.closed) return;
    this.closed = true;
    for (const cleanup of this.cleanupListeners) cleanup();
    this.cleanupListeners = [];
    this.activeFile = null;
    try {
      this.dc?.close();
    } catch {
      // Ignore
    }
    try {
      this.pc?.close();
    } catch {
      // Ignore
    }
    this.dc = null;
    this.pc = null;
  }
}
