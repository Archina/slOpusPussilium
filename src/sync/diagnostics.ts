export type DiagnosticMode = "deck-gift" | "trusted-sync" | "transport-test";
export type DiagnosticRole = "initiator" | "responder";
export type PermissionStateValue = PermissionState | "unsupported" | "unavailable";

export type CandidateSummary = {
  side: "local" | "remote";
  type: string;
  protocol: string;
  addressFamily: "ipv4" | "ipv6" | "mdns" | "unknown";
  relayProtocol?: string;
  tcpType?: string;
  networkType?: string;
};

export type DiagnosticTimelineEntry = {
  at: number;
  event: string;
  value?: string;
};

export type SelectedRoute = {
  localType: string;
  remoteType: string;
  protocol: string;
  localNetworkType?: string;
  remoteNetworkType?: string;
  relayProtocol?: string;
};

export type SyncDiagnosticReport = {
  id: string;
  sessionId: string;
  mode: DiagnosticMode;
  role: DiagnosticRole;
  startedAt: number;
  updatedAt: number;
  outcome: "in-progress" | "connected" | "success" | "failed" | "cancelled";
  error?: string;
  environment: {
    userAgent: string;
    platform: string;
    language: string;
    secureContext: boolean;
    online: boolean;
    effectiveType?: string;
  };
  permissions: {
    camera: PermissionStateValue;
    localNetwork: PermissionStateValue;
  };
  states: {
    signaling: string;
    iceGathering: string;
    iceConnection: string;
    connection: string;
    dataChannel: string;
  };
  candidates: CandidateSummary[];
  selectedRoute?: SelectedRoute;
  timeline: DiagnosticTimelineEntry[];
};

export type SyncDiagnosticsSession = {
  report: SyncDiagnosticReport;
  record(event: string, value?: string): void;
  recordRemoteDescription(description: RTCSessionDescriptionInit): void;
  attachConnection(connection: RTCPeerConnection): void;
  attachChannel(channel: RTCDataChannel): void;
  refreshSelectedRoute(connection: RTCPeerConnection): Promise<void>;
  connected(): void;
  success(): void;
  failure(reason: unknown): void;
  cancel(): void;
};

const STORAGE_KEY = "opus-pusillium:sync-diagnostics:v1";
const MAX_REPORTS = 12;
const MAX_TIMELINE = 120;
const sessionsByConnection = new WeakMap<RTCPeerConnection, SyncDiagnosticsSession>();

function environment(): SyncDiagnosticReport["environment"] {
  const extendedNavigator = navigator as Navigator & { connection?: { effectiveType?: string }; userAgentData?: { platform?: string } };
  const connection = extendedNavigator.connection;
  return {
    userAgent: navigator.userAgent,
    platform: extendedNavigator.userAgentData?.platform ?? navigator.platform ?? "unknown",
    language: navigator.language,
    secureContext: globalThis.isSecureContext,
    online: navigator.onLine,
    effectiveType: connection?.effectiveType,
  };
}

async function queryPermission(name: string): Promise<PermissionStateValue> {
  if (!navigator.permissions?.query) return "unavailable";
  try {
    const result = await navigator.permissions.query({ name: name as PermissionName });
    return result.state;
  } catch {
    return "unsupported";
  }
}

function addressFamily(address: string | undefined) {
  if (!address) return "unknown" as const;
  if (address.endsWith(".local")) return "mdns" as const;
  if (address.includes(":")) return "ipv6" as const;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(address)) return "ipv4" as const;
  return "unknown" as const;
}

function sanitizeCandidate(candidate: RTCIceCandidate, side: CandidateSummary["side"]): CandidateSummary {
  return {
    side,
    type: candidate.type ?? "unknown",
    protocol: candidate.protocol ?? "unknown",
    addressFamily: addressFamily(candidate.address ?? undefined),
    relayProtocol: (candidate as RTCIceCandidate & { relayProtocol?: string }).relayProtocol,
    tcpType: candidate.tcpType ?? undefined,
  };
}

function parseCandidateLine(line: string, side: CandidateSummary["side"]): CandidateSummary | null {
  const value = line.replace(/^a=/, "").trim();
  if (!value.startsWith("candidate:")) return null;
  const parts = value.split(/\s+/);
  const typeIndex = parts.indexOf("typ");
  if (parts.length < 6 || typeIndex < 0) return null;
  const extension = (key: string) => {
    const index = parts.indexOf(key);
    return index >= 0 ? parts[index + 1] : undefined;
  };
  return {
    side,
    protocol: parts[2]?.toLowerCase() ?? "unknown",
    addressFamily: addressFamily(parts[4]),
    type: parts[typeIndex + 1] ?? "unknown",
    tcpType: extension("tcptype"),
    relayProtocol: extension("raddr") ? undefined : extension("relayProtocol"),
  };
}

function uniqueCandidates(candidates: CandidateSummary[]) {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = JSON.stringify(candidate);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function listSyncDiagnostics(): SyncDiagnosticReport[] {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value ? JSON.parse(value) as SyncDiagnosticReport[] : [];
  } catch {
    return [];
  }
}

export function clearSyncDiagnostics() {
  localStorage.removeItem(STORAGE_KEY);
}

function persist(report: SyncDiagnosticReport) {
  report.updatedAt = Date.now();
  report.timeline = report.timeline.slice(-MAX_TIMELINE);
  const reports = listSyncDiagnostics().filter((entry) => entry.id !== report.id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify([report, ...reports].slice(0, MAX_REPORTS)));
}

function errorMessage(reason: unknown) {
  if (reason instanceof Error) return reason.message;
  return typeof reason === "string" ? reason : "Unknown synchronization error";
}

export function diagnosticsForConnection(connection?: RTCPeerConnection) {
  return connection ? sessionsByConnection.get(connection) : undefined;
}

export function startSyncDiagnostics(mode: DiagnosticMode, role: DiagnosticRole, sessionId: string): SyncDiagnosticsSession {
  const report: SyncDiagnosticReport = {
    id: crypto.randomUUID(),
    sessionId,
    mode,
    role,
    startedAt: Date.now(),
    updatedAt: Date.now(),
    outcome: "in-progress",
    environment: environment(),
    permissions: { camera: "unavailable", localNetwork: "unavailable" },
    states: { signaling: "new", iceGathering: "new", iceConnection: "new", connection: "new", dataChannel: "none" },
    candidates: [],
    timeline: [],
  };

  const record = (event: string, value?: string) => {
    report.timeline.push({ at: Date.now(), event, value });
    persist(report);
  };

  const session: SyncDiagnosticsSession = {
    report,
    record,
    recordRemoteDescription(description) {
      const lines = description.sdp?.split(/\r?\n/) ?? [];
      const parsed = lines.map((line) => parseCandidateLine(line, "remote")).filter((candidate): candidate is CandidateSummary => Boolean(candidate));
      report.candidates = uniqueCandidates([...report.candidates, ...parsed]);
      record("remote-description", `${description.type ?? "unknown"}; ${parsed.length} candidates`);
    },
    attachConnection(connection) {
      sessionsByConnection.set(connection, session);
      const update = () => {
        report.states.signaling = connection.signalingState;
        report.states.iceGathering = connection.iceGatheringState;
        report.states.iceConnection = connection.iceConnectionState;
        report.states.connection = connection.connectionState;
        record("connection-state", `${connection.connectionState}/${connection.iceConnectionState}/${connection.signalingState}`);
        if (connection.connectionState === "connected") {
          report.outcome = "connected";
          void session.refreshSelectedRoute(connection);
        } else if (connection.connectionState === "failed") {
          report.outcome = "failed";
        }
      };
      connection.addEventListener("connectionstatechange", update);
      connection.addEventListener("iceconnectionstatechange", update);
      connection.addEventListener("icegatheringstatechange", update);
      connection.addEventListener("signalingstatechange", update);
      connection.addEventListener("icecandidate", (event) => {
        if (!event.candidate) {
          record("ice-gathering-complete", `${report.candidates.filter((candidate) => candidate.side === "local").length} local candidates`);
          return;
        }
        report.candidates = uniqueCandidates([...report.candidates, sanitizeCandidate(event.candidate, "local")]);
        record("local-candidate", `${event.candidate.type ?? "unknown"}/${event.candidate.protocol ?? "unknown"}/${addressFamily(event.candidate.address ?? undefined)}`);
      });
      connection.addEventListener("icecandidateerror", (event) => {
        const candidateError = event as RTCPeerConnectionIceErrorEvent;
        record("ice-candidate-error", `${candidateError.errorCode} ${candidateError.errorText}`);
      });
      update();
    },
    attachChannel(channel) {
      const update = () => {
        report.states.dataChannel = channel.readyState;
        record("data-channel", channel.readyState);
      };
      channel.addEventListener("open", update);
      channel.addEventListener("close", update);
      channel.addEventListener("error", () => record("data-channel-error"));
      update();
    },
    async refreshSelectedRoute(connection) {
      try {
        const stats = await connection.getStats();
        const records = new Map<string, Record<string, unknown>>();
        stats.forEach((value) => records.set(value.id, value as unknown as Record<string, unknown>));
        let pair: Record<string, unknown> | undefined;
        for (const value of records.values()) {
          if (value.type === "transport" && value.selectedCandidatePairId) pair = records.get(String(value.selectedCandidatePairId));
        }
        if (!pair) {
          for (const value of records.values()) {
            if (value.type === "candidate-pair" && (value.selected === true || (value.nominated === true && value.state === "succeeded"))) pair = value;
          }
        }
        if (!pair) { record("selected-route", "not available"); return; }
        const local = records.get(String(pair.localCandidateId)) ?? {};
        const remote = records.get(String(pair.remoteCandidateId)) ?? {};
        report.selectedRoute = {
          localType: String(local.candidateType ?? "unknown"),
          remoteType: String(remote.candidateType ?? "unknown"),
          protocol: String(local.protocol ?? remote.protocol ?? "unknown"),
          localNetworkType: local.networkType ? String(local.networkType) : undefined,
          remoteNetworkType: remote.networkType ? String(remote.networkType) : undefined,
          relayProtocol: local.relayProtocol ? String(local.relayProtocol) : undefined,
        };
        record("selected-route", `${report.selectedRoute.localType}→${report.selectedRoute.remoteType}/${report.selectedRoute.protocol}`);
      } catch (reason) {
        record("selected-route-error", errorMessage(reason));
      }
    },
    connected() {
      report.outcome = "connected";
      record("connected");
    },
    success() {
      report.outcome = "success";
      record("transfer-complete");
    },
    failure(reason) {
      report.outcome = "failed";
      report.error = errorMessage(reason);
      record("failure", report.error);
    },
    cancel() {
      report.outcome = "cancelled";
      record("cancelled");
    },
  };

  persist(report);
  void Promise.all([queryPermission("camera"), queryPermission("local-network-access")]).then(([camera, localNetwork]) => {
    report.permissions = { camera, localNetwork };
    record("permissions", `camera=${camera}; local-network=${localNetwork}`);
  });
  return session;
}

export function diagnosticsSummary(report: SyncDiagnosticReport) {
  if (report.permissions.camera === "denied") return "Camera permission is denied. Use the text code or restore camera permission in site settings.";
  const local = report.candidates.filter((candidate) => candidate.side === "local");
  const remote = report.candidates.filter((candidate) => candidate.side === "remote");
  if (local.length === 0) return "No local ICE candidates were gathered. Check browser privacy settings, firewall, VPN, and local-network access.";
  if (remote.length === 0) return "No remote candidates were present in the scanned answer. Recreate both pairing codes and keep both screens open.";
  if (report.states.iceConnection === "failed" || report.states.connection === "failed") return "The browsers exchanged candidates but could not route traffic. Check guest Wi-Fi, AP/client isolation, VLAN rules, VPN, and firewalls.";
  if (report.states.iceConnection === "connected" && report.states.dataChannel !== "open" && report.outcome !== "success") return "ICE connected but the DataChannel did not open. This points to a browser/WebRTC compatibility issue rather than LAN routing.";
  if (report.selectedRoute?.localType === "relay") return "The selected route used a relay rather than a direct LAN path.";
  if (report.outcome === "success") return `Synchronization succeeded using ${report.selectedRoute?.localType ?? "an unknown"}→${report.selectedRoute?.remoteType ?? "unknown"} ${report.selectedRoute?.protocol ?? "route"}.`;
  return "The report is incomplete. Reproduce the failure without closing either pairing screen, then reopen diagnostics.";
}

export function diagnosticsJson(report: SyncDiagnosticReport) {
  return JSON.stringify({ ...report, sanitized: true, note: "No raw IP addresses, SDP, passphrases, or deck data are included." }, null, 2);
}
