import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import toast from 'react-hot-toast';
import { AuthContext } from './AuthContext';
import api, { SOCKET_BASE_URL } from '../services/AxiosSetup';
import {
  cleanupExpiredDocuments,
  requestPersistentStorage,
  saveDocument,
  saveLocalOrder,
  saveTransferMetadata,
} from '../lib/storage/shopStorageManager';
import { downloadFileFromB2 } from '../lib/storage/b2Transfer';
import { computeSha256Hex } from '../lib/validation/fileValidator';

const ShopSocketContext = createContext({
  isSocketConnected: false,
  isShopOnline: false,
  incomingTransfers: [],
  activeTransferProgress: {},
  acceptIncomingTransfer: async () => {},
  rejectIncomingTransfer: async () => {},
  ordersVersion: 0,
  bumpOrdersVersion: () => {},
});

export const ShopSocketProvider = ({ children }) => {
  const { accessToken, shop, setShop } = useContext(AuthContext);
  const [isSocketConnected, setIsSocketConnected] = useState(false);
  const [isShopOnline, setIsShopOnline] = useState(false);
  const [incomingTransfers, setIncomingTransfers] = useState([]);
  const [activeTransferProgress, setActiveTransferProgress] = useState({});
  const [ordersVersion, setOrdersVersion] = useState(0);

  const socketRef = useRef(null);

  const bumpOrdersVersion = useCallback(() => {
    setOrdersVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!shop?._id) return;
    // Run startup local retention cleanup & request persistent browser storage
    cleanupExpiredDocuments(shop._id).catch(() => {});
    requestPersistentStorage().catch(() => {});
  }, [shop?._id]);

  useEffect(() => {
    if (!accessToken || !shop?._id) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setIsSocketConnected(false);
      setIsShopOnline(false);
      return;
    }

    const socket = io(SOCKET_BASE_URL, {
      auth: { accessToken },
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    let heartbeatTimer = null;

    socket.on('connect', () => {
      setIsSocketConnected(true);
      setIsShopOnline(true);
      socket.emit('shop:presence', { online: true });
      heartbeatTimer = setInterval(() => {
        socket.emit('shop:heartbeat');
      }, 15000);
    });

    socket.on('disconnect', () => {
      setIsSocketConnected(false);
      setIsShopOnline(false);
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    });

    socket.on('transfer:incoming', (payload) => {
      setIncomingTransfers((prev) => {
        if (prev.some((t) => t.transferId === payload.transferId)) return prev;
        return [{ ...payload, status: 'requested' }, ...prev];
      });

      socket.on('transfer:uploaded', (payload) => {
        setIncomingTransfers((prev) =>
          prev.map((t) =>
            t.transferId === payload.transferId ? { ...t, status: 'uploaded' } : t
          )
        );
      });
    });

    socket.on('transfer:cancelled', (payload) => {
      setIncomingTransfers((prev) =>
        prev.map((t) =>
          t.transferId === payload.transferId
            ? { ...t, status: 'cancelled', failureReason: payload.reason }
            : t
        )
      );
    });

    socket.on('transfer:failed', (payload) => {
      setIncomingTransfers((prev) =>
        prev.map((t) =>
          t.transferId === payload.transferId
            ? { ...t, status: 'failed', failureReason: payload.reason }
            : t
        )
      );
    });

    return () => {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [accessToken, shop?._id]);

  useEffect(
    () => () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    },
    []
  );

  const acceptIncomingTransfer = useCallback(
    async (transfer) => {
      const socket = socketRef.current;
      if (!socket || !shop?._id) {
        toast.error('Shop connection is offline');
        return;
      }

      const transferId = transfer.transferId;
      setIncomingTransfers((prev) =>
        prev.map((t) => (t.transferId === transferId ? { ...t, status: 'connecting' } : t))
      );

      try {
        await api.post(`/transfers/${transferId}/accept`);
        const { data: downloadData } = await api.get(`/transfers/${transferId}/downloads`);
        const downloadUrls = Array.isArray(downloadData?.downloadUrls)
          ? downloadData.downloadUrls
          : [];
        const downloadByFileId = new Map(
          downloadUrls.map((item) => [item.fileId, item])
        );

            const retentionDays = shop.settings?.documentRetentionDays || 7;
            const tempOrderId = `pending_${transferId}`;
            const filesMeta = [];
            const receivedFiles = [];

        for (let index = 0; index < (transfer.fileSummary || []).length; index += 1) {
          const file = transfer.fileSummary[index];
          const downloadDescriptor = downloadByFileId.get(file.fileId);
          if (!downloadDescriptor) {
            throw new Error(`Download URL missing for ${file.originalName}`);
          }

          setActiveTransferProgress((prev) => ({
            ...prev,
            [transferId]: {
              state: 'transferring',
              bytesTransferred: 0,
              totalBytes: file.size,
              percent: 0,
              currentFileIndex: index + 1,
              totalFiles: transfer.fileSummary.length,
              currentFileName: file.originalName,
              message: `Downloading ${file.originalName}...`,
            },
          }));

          const blob = await downloadFileFromB2(downloadDescriptor, (percent) => {
            setActiveTransferProgress((prev) => ({
              ...prev,
              [transferId]: {
                state: 'transferring',
                bytesTransferred: Math.round((file.size * percent) / 100),
                totalBytes: file.size,
                percent,
                currentFileIndex: index + 1,
                totalFiles: transfer.fileSummary.length,
                currentFileName: file.originalName,
                message: `Downloading ${file.originalName}...`,
              },
            }));
          });
          const checksum = await computeSha256Hex(blob);
          if (checksum !== file.checksum) {
            throw new Error(`Checksum mismatch for ${file.originalName}`);
          }

              const localStorageKey = `${transferId}:${file.fileId}`;
              await saveDocument({
                localStorageKey,
                shopId: shop._id,
                orderId: tempOrderId,
                transferId,
                fileId: file.fileId,
                originalName: file.originalName,
                mimeType: file.mimeType,
                size: file.size,
                checksum: file.checksum,
                blob,
                retentionDays,
              });
          receivedFiles.push({
            fileId: file.fileId,
            originalName: file.originalName,
            mimeType: file.mimeType,
            size: file.size,
            checksum,
            blob,
          });
              filesMeta.push({
                fileId: file.fileId,
                originalName: file.originalName,
                mimeType: file.mimeType,
                size: file.size,
                checksum: file.checksum,
                localStorageKey,
                verified: true,
              });
        }

            const customerData = {
              name: transfer.customerSummary?.name || 'Walk-in Customer',
              phone: '0000000000',
              email: '',
              consent: {
                given: true,
                consentedAt: new Date().toISOString(),
                policyVersion: 'v1',
              },
            };

            const { data } = await api.post(`/shops/${shop._id}/orders`, {
              transferId,
              customer: customerData,
              serviceName: transfer.printDetails?.serviceName || 'Document Printing',
              files: filesMeta,
              printDetails: {
                copies: transfer.printDetails?.copies || 1,
                colorMode: transfer.printDetails?.colorMode || 'bw',
                paperSize: transfer.printDetails?.paperSize || 'A4',
                sided: transfer.printDetails?.sided || 'single',
                instructions: transfer.printDetails?.instructions || '',
              },
            });

            const createdOrder = data.order;
            // Re-associate IndexedDB document records with the persisted Mongo orderId
            for (const file of receivedFiles) {
              const localStorageKey = `${transferId}:${file.fileId}`;
              await saveDocument({
                localStorageKey,
                shopId: shop._id,
                orderId: createdOrder._id,
                transferId,
                fileId: file.fileId,
                originalName: file.originalName,
                mimeType: file.mimeType,
                size: file.size,
                checksum: file.checksum,
                blob: file.blob,
                retentionDays,
              });
            }

            await saveLocalOrder({
              orderId: createdOrder._id,
              shopId: shop._id,
              orderNumber: createdOrder.orderNumber,
              customerName: customerData.name,
              customerPhone: customerData.phone,
              status: createdOrder.status,
              printDetails: createdOrder.printDetails,
              fileKeys: filesMeta.map((f) => f.localStorageKey),
              totalAmount: createdOrder.totalAmount || 0,
              createdAt: Date.now(),
              expiresAt: Date.now() + retentionDays * 24 * 60 * 60 * 1000,
            });

            await saveTransferMetadata({
              transferId,
              shopId: shop._id,
              status: 'completed',
              direction: 'incoming',
              fileCount: receivedFiles.length,
              totalBytes: receivedFiles.reduce((s, f) => s + f.size, 0),
              createdAt: Date.now(),
              expiresAt: Date.now() + retentionDays * 24 * 60 * 60 * 1000,
            });

            socketRef.current?.emit('transfer:completed', {
              transferId,
              orderId: createdOrder._id,
              orderNumber: createdOrder.orderNumber,
              trackingToken: data.trackingToken || '',
            });

            setIncomingTransfers((prev) =>
              prev.map((t) =>
                t.transferId === transferId
                  ? { ...t, status: 'completed', orderNumber: createdOrder.orderNumber }
                  : t
              )
            );
            bumpOrdersVersion();
            toast.success(`Order ${createdOrder.orderNumber} received & verified locally!`);
      } catch (err) {
            const msg = err instanceof Error ? err.message : 'Failed to store received files';
            socketRef.current?.emit('transfer:failed', { transferId, reason: msg });
            setIncomingTransfers((prev) =>
              prev.map((t) =>
                t.transferId === transferId ? { ...t, status: 'failed', failureReason: msg } : t
              )
            );
            toast.error(msg);
      }
    },
    [bumpOrdersVersion, shop]
  );

  const rejectIncomingTransfer = useCallback(async (transferId, reason = 'Declined by shop') => {
    const socket = socketRef.current;
    if (socket) {
      socket.emit('transfer:reject', { transferId, reason });
    }
    setIncomingTransfers((prev) =>
      prev.map((t) =>
        t.transferId === transferId ? { ...t, status: 'rejected', failureReason: reason } : t
      )
    );
  }, []);

  useEffect(() => {
    if (shop && typeof setShop === 'function') {
      // Keep shop presence indicator synced locally without overwriting full shop object unnecessarily
    }
  }, [isShopOnline, shop, setShop]);

  return (
    <ShopSocketContext.Provider
      value={{
        isSocketConnected,
        isShopOnline,
        incomingTransfers,
        activeTransferProgress,
        acceptIncomingTransfer,
        rejectIncomingTransfer,
        ordersVersion,
        bumpOrdersVersion,
      }}
    >
      {children}
    </ShopSocketContext.Provider>
  );
};

export const useShopSocket = () => useContext(ShopSocketContext);
