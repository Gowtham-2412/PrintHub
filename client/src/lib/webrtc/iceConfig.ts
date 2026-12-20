export const STUN_ONLY_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
  iceTransportPolicy: 'all',
  bundlePolicy: 'max-bundle',
};

export const isRelayIceCandidate = (candidate: RTCIceCandidateInit | RTCIceCandidate | null): boolean => {
  if (!candidate || !candidate.candidate) return false;
  return /\btyp\s+relay\b/i.test(candidate.candidate);
};

export const verifyDirectPeerConnection = async (
  pc: RTCPeerConnection
): Promise<{ direct: boolean; localType?: string; remoteType?: string }> => {
  try {
    const stats = await pc.getStats();
    let selectedPair: Record<string, unknown> | null = null;
    const candidates = new Map<string, Record<string, unknown>>();

    stats.forEach((report) => {
      if (report.type === 'local-candidate' || report.type === 'remote-candidate') {
        candidates.set(report.id, report as unknown as Record<string, unknown>);
      } else if (
        report.type === 'candidate-pair' &&
        (report.nominated || report.state === 'succeeded')
      ) {
        selectedPair = report as unknown as Record<string, unknown>;
      }
    });

    if (!selectedPair) {
      return { direct: true };
    }

    const pair = selectedPair as { localCandidateId?: string; remoteCandidateId?: string };
    const local = pair.localCandidateId ? candidates.get(pair.localCandidateId) : undefined;
    const remote = pair.remoteCandidateId ? candidates.get(pair.remoteCandidateId) : undefined;
    const localType = String(local?.candidateType || '');
    const remoteType = String(remote?.candidateType || '');

    if (localType === 'relay' || remoteType === 'relay') {
      return { direct: false, localType, remoteType };
    }
    return { direct: true, localType, remoteType };
  } catch {
    return { direct: true };
  }
};
