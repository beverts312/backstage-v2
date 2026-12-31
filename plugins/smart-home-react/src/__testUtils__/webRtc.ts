/** An `RTCPeerConnection` that does what a test says. */
export class FakeConnection extends EventTarget {
  static all: FakeConnection[] = [];
  /** Whether new ones wait for `finishGathering`. */
  static isGathering = false;

  connectionState = 'new';
  iceGatheringState = FakeConnection.isGathering ? 'gathering' : 'complete';
  localDescription?: { sdp: string };
  readonly transceivers: Array<[string, string]> = [];

  iceConnectionState = 'checking';
  remoteDescription?: { sdp: string };

  constructor(readonly configuration?: object) {
    super();
    FakeConnection.all.push(this);
  }

  addTransceiver(kind: string, { direction }: { direction: string }) {
    this.transceivers.push([kind, direction]);
  }

  async createOffer() {
    return { type: 'offer', sdp: 'offer' };
  }

  async setLocalDescription(description: { sdp: string }) {
    this.localDescription = description;
  }

  async setRemoteDescription(description: { sdp: string }) {
    this.remoteDescription = description;
  }

  async getStats() {
    return new Map([
      ['v', { type: 'inbound-rtp', kind: 'video', packetsReceived: 3 }],
    ]);
  }

  close() {
    this.connectionState = 'closed';
  }

  finishGathering() {
    this.iceGatheringState = 'complete';
    this.dispatchEvent(new Event('icegatheringstatechange'));
  }

  change(state: string) {
    this.connectionState = state;
    this.dispatchEvent(new Event('connectionstatechange'));
  }
}

/** jsdom has no WebRTC. Returns a function that takes it away again. */
export function installFakeWebRtc() {
  FakeConnection.all = [];
  FakeConnection.isGathering = false;
  const scope = globalThis as any;
  scope.RTCPeerConnection = FakeConnection;
  scope.MediaStream = class {
    addTrack() {}
  };
  return () => {
    delete scope.RTCPeerConnection;
    delete scope.MediaStream;
  };
}
