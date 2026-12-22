import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  CHUNK_SIZE_BYTES,
  decodeBinaryChunk,
  encodeBinaryChunk,
} from '../lib/webrtc/protocol';
import { isRelayIceCandidate, STUN_ONLY_RTC_CONFIG } from '../lib/webrtc/iceConfig';
import {
  WebRTCFileReceiver,
  WebRTCFileSender,
  type ReceivedFileResult,
  type SignallingChannel,
} from '../lib/webrtc/transferSession';
import { computeSha256Hex, validateDocumentFile } from '../lib/validation/fileValidator';

class InMemoryBusSignalling {
  private listeners = new Map<string, Set<(...args: unknown[]) => void>>();

  createChannel(peerName: 'sender' | 'receiver', partner: InMemoryBusSignalling): SignallingChannel {
    return {
      emit: (event, payload) => {
        queueMicrotask(() => partner.dispatch(event, payload));
      },
      on: (event, handler) => {
        const set = this.listeners.get(`${peerName}:${event}`) || new Set();
        set.add(handler);
        this.listeners.set(`${peerName}:${event}`, set);
      },
      off: (event, handler) => {
        this.listeners.get(`${peerName}:${event}`)?.delete(handler);
      },
    };
  }

  dispatch(event: string, payload: unknown) {
    for (const [key, set] of this.listeners.entries()) {
      if (key.endsWith(`:${event}`)) {
        for (const fn of set) fn(payload);
      }
    }
  }
}

class MockDataChannel extends EventTarget {
  readyState: RTCDataChannelState = 'connecting';
  binaryType: BinaryType = 'arraybuffer';
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  ordered = true;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  peerChannel: MockDataChannel | null = null;

  send(data: string | ArrayBuffer) {
    if (this.readyState !== 'open') throw new Error('Channel not open');
    const target = this.peerChannel;
    queueMicrotask(() => {
      if (target && target.readyState === 'open') {
        target.onmessage?.({ data } as MessageEvent);
      }
    });
  }

  close() {
    this.readyState = 'closed';
    this.onclose?.();
    this.dispatchEvent(new Event('close'));
  }
}

class MockRTCPeerConnection {
  connectionState: RTCPeerConnectionState = 'new';
  onicecandidate: ((ev: { candidate: null }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  ondatachannel: ((ev: { channel: MockDataChannel }) => void) | null = null;
  partner: MockRTCPeerConnection | null = null;
  localChannel: MockDataChannel | null = null;

  static link(a: MockRTCPeerConnection, b: MockRTCPeerConnection) {
    a.partner = b;
    b.partner = a;
  }

  createDataChannel(_label: string, opts?: RTCDataChannelInit) {
    const dc = new MockDataChannel();
    dc.ordered = Boolean(opts?.ordered ?? true);
    this.localChannel = dc;
    return dc as unknown as RTCDataChannel;
  }

  async createOffer() {
    return { type: 'offer' as const, sdp: 'v=0 mock-offer' };
  }

  async createAnswer() {
    return { type: 'answer' as const, sdp: 'v=0 mock-answer' };
  }

  async setLocalDescription() {}

  async setRemoteDescription(desc: RTCSessionDescriptionInit) {
    if (desc.type === 'answer' && this.partner && this.localChannel) {
      const remoteDc = new MockDataChannel();
      this.localChannel.peerChannel = remoteDc;
      remoteDc.peerChannel = this.localChannel;
      this.partner.ondatachannel?.({ channel: remoteDc });

      queueMicrotask(() => {
        this.connectionState = 'connected';
        if (this.partner) this.partner.connectionState = 'connected';
        if (this.localChannel) {
          this.localChannel.readyState = 'open';
          remoteDc.readyState = 'open';
          remoteDc.onopen?.();
          this.localChannel.onopen?.();
        }
      });
    }
  }

  async addIceCandidate() {}

  async getStats() {
    return new Map();
  }

  close() {
    this.connectionState = 'closed';
  }
}

describe('WebRTC Binary Protocol, Direct-Only ICE, & File Validation', () => {
  const originalRTC = globalThis.RTCPeerConnection;
  const originalSessionDesc = globalThis.RTCSessionDescription;
  const originalIceCand = globalThis.RTCIceCandidate;

  beforeEach(() => {
    const peers: MockRTCPeerConnection[] = [];
    globalThis.RTCPeerConnection = class extends MockRTCPeerConnection {
      constructor() {
        super();
        peers.push(this);
        if (peers.length === 2) {
          MockRTCPeerConnection.link(peers[0], peers[1]);
        }
      }
    } as unknown as typeof RTCPeerConnection;

    globalThis.RTCSessionDescription = class {
      type: RTCSdpType;
      sdp: string;
      constructor(init: RTCSessionDescriptionInit) {
        this.type = init.type!;
        this.sdp = init.sdp || '';
      }
    } as unknown as typeof RTCSessionDescription;

    globalThis.RTCIceCandidate = class {
      candidate: string;
      constructor(init: RTCIceCandidateInit) {
        this.candidate = init.candidate || '';
      }
    } as unknown as typeof RTCIceCandidate;
  });

  afterEach(() => {
    globalThis.RTCPeerConnection = originalRTC;
    globalThis.RTCSessionDescription = originalSessionDesc;
    globalThis.RTCIceCandidate = originalIceCand;
    vi.restoreAllMocks();
  });

  it('uses STUN-only ICE config and filters relay ICE candidates', () => {
    expect(STUN_ONLY_RTC_CONFIG.iceServers?.every((s) => String(s.urls).startsWith('stun:'))).toBe(
      true
    );
    expect(
      isRelayIceCandidate({
        candidate: 'candidate:1 1 UDP 1 192.0.2.1 3478 typ relay',
      })
    ).toBe(true);
    expect(
      isRelayIceCandidate({
        candidate: 'candidate:2 1 UDP 1 192.168.1.5 5555 typ host',
      })
    ).toBe(false);
  });

  it('encodes and decodes 16KB binary chunk frames accurately', () => {
    const payload = new Uint8Array(CHUNK_SIZE_BYTES).fill(42);
    const frame = encodeBinaryChunk(
      { transferId: 't1', fileId: 'f1', seq: 3, size: payload.byteLength },
      payload
    );
    const decoded = decodeBinaryChunk(frame);
    expect(decoded.header).toEqual({
      transferId: 't1',
      fileId: 'f1',
      seq: 3,
      size: CHUNK_SIZE_BYTES,
    });
    expect(decoded.payload[0]).toBe(42);
    expect(decoded.payload[CHUNK_SIZE_BYTES - 1]).toBe(42);
  });

  it('validates file magic signatures and rejects spoofed files', async () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const validPdf = new File([pdfBytes], 'notes.pdf', { type: 'application/octet-stream' });
    const validated = await validateDocumentFile(validPdf, { maxFileSizeMB: 25 });
    expect(validated.canonicalMimeType).toBe('application/pdf');
    expect(validated.checksum).toHaveLength(64);

    const fakePdf = new File(['<html>not a pdf</html>'], 'evil.pdf', { type: 'application/pdf' });
    await expect(validateDocumentFile(fakePdf)).rejects.toThrow(/signature verification/i);
  });

  it('completes chunked multi-chunk WebRTC transfer with SHA-256 verification', async () => {
    // 40 KB PDF (> 2 chunks of 16 KB)
    const bytes = new Uint8Array(40 * 1024);
    bytes.set([0x25, 0x50, 0x44, 0x46, 0x2d], 0);
    for (let i = 5; i < bytes.length; i += 1) bytes[i] = i % 251;

    const file = new File([bytes], 'large-assignment.pdf', { type: 'application/pdf' });
    const validated = await validateDocumentFile(file);
    const expectedChecksum = await computeSha256Hex(file);

    const senderBus = new InMemoryBusSignalling();
    const receiverBus = new InMemoryBusSignalling();
    const senderChannel = senderBus.createChannel('sender', receiverBus);
    const receiverChannel = receiverBus.createChannel('receiver', senderBus);

    let receivedResult: ReceivedFileResult[] = [];

    const receiver = new WebRTCFileReceiver({
      transferId: 'tr-test-1',
      signalling: receiverChannel,
      onProgress: () => {},
      onFilesVerified: async (files) => {
        receivedResult = files;
        receiverChannel.emit('transfer:completed', { transferId: 'tr-test-1', orderNumber: 'PH-1' });
      },
    });

    const sender = new WebRTCFileSender({
      transferId: 'tr-test-1',
      files: [validated],
      customer: { name: 'Kiran', phone: '9876543210', consentGiven: true },
      signalling: senderChannel,
      onProgress: () => {},
    });

    receiver.start();
    const senderPromise = sender.start();
    queueMicrotask(() => {
      senderBus.dispatch('transfer:accept', { transferId: 'tr-test-1' });
    });

    await senderPromise;
    expect(receivedResult).toHaveLength(1);
    expect(receivedResult[0].checksum).toBe(expectedChecksum);
    expect(receivedResult[0].size).toBe(bytes.length);
  });

  it('does not falsely fail when DataChannel closes after files finish before Socket.IO transfer:completed arrives', async () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const file = new File([pdfBytes], 'race-check.pdf', { type: 'application/pdf' });
    const validated = await validateDocumentFile(file);

    const senderBus = new InMemoryBusSignalling();
    const receiverBus = new InMemoryBusSignalling();
    const senderChannel = senderBus.createChannel('sender', receiverBus);
    const receiverChannel = receiverBus.createChannel('receiver', senderBus);

    const receiver = new WebRTCFileReceiver({
      transferId: 'tr-race-1',
      signalling: receiverChannel,
      onProgress: () => {},
      onFilesVerified: async () => {
        // Return order metadata; DataChannel ack + delayed Socket.IO event should both succeed
        setTimeout(() => {
          senderBus.dispatch('transfer:completed', {
            transferId: 'tr-race-1',
            orderId: 'ord-race-1',
            orderNumber: 'PH-RACE-1',
            trackingToken: 'tok-race-1',
          });
        }, 30);
        return {
          orderId: 'ord-race-1',
          orderNumber: 'PH-RACE-1',
          trackingToken: 'tok-race-1',
        };
      },
    });

    const sender = new WebRTCFileSender({
      transferId: 'tr-race-1',
      files: [validated],
      signalling: senderChannel,
      onProgress: () => {},
    });

    receiver.start();
    const senderPromise = sender.start();
    queueMicrotask(() => {
      senderBus.dispatch('transfer:accept', { transferId: 'tr-race-1' });
    });

    const result = await senderPromise;
    expect(result).toMatchObject({
      orderId: 'ord-race-1',
      orderNumber: 'PH-RACE-1',
      trackingToken: 'tok-race-1',
    });
  });

  it('requests a transfer:sync on start so an early shop accept is replayed', async () => {
    const emitted: Array<{ event: string; payload: unknown }> = [];
    const channel: SignallingChannel = {
      emit: (event, payload) => emitted.push({ event, payload }),
      on: () => {},
      off: () => {},
    };

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const validated = await validateDocumentFile(new File([pdfBytes], 'sync.pdf', { type: 'application/pdf' }));

    const sender = new WebRTCFileSender({
      transferId: 'tr-sync-1',
      files: [validated],
      signalling: channel,
      onProgress: () => {},
    });

    const promise = sender.start();
    // Cancel right away so the pending start() settles without a real peer.
    queueMicrotask(() => sender.cancel('done'));

    await promise.catch(() => {});
    expect(emitted.some((e) => e.event === 'transfer:sync' && (e.payload as { transferId?: string }).transferId === 'tr-sync-1')).toBe(true);
  });

  it('supports clean transfer cancellation', async () => {
    const senderBus = new InMemoryBusSignalling();
    const receiverBus = new InMemoryBusSignalling();
    const senderChannel = senderBus.createChannel('sender', receiverBus);

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const file = new File([pdfBytes], 'cancel.pdf', { type: 'application/pdf' });
    const validated = await validateDocumentFile(file);

    const sender = new WebRTCFileSender({
      transferId: 'tr-cancel-1',
      files: [validated],
      signalling: senderChannel,
      onProgress: () => {},
    });

    const promise = sender.start();
    queueMicrotask(() => {
      sender.cancel('User aborted');
      senderBus.dispatch('transfer:cancelled', { transferId: 'tr-cancel-1', reason: 'User aborted' });
    });

    await expect(promise).rejects.toThrow(/User aborted/i);
  });
});
