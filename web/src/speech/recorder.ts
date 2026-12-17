import { concat, toPcm16 } from '@/speech/pcm';

/** Sammelt die Samples des Mikrofons im Audio-Thread und schickt sie an die Seite. */
const WORKLET = `
class Collector extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) this.port.postMessage(channel.slice(0));
    return true;
  }
}
registerProcessor('jarvos-collector', Collector);
`;

export interface Recording {
  /** Beendet die Aufnahme und liefert PCM mit 16 kHz, 16 Bit, mono. */
  stop: () => Promise<Int16Array<ArrayBuffer>>;
  cancel: () => void;
}

/** Nimmt vom Mikrofon auf, bis `stop` gerufen wird. */
export async function record(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const context = new AudioContext();
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
  try {
    await context.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const source = context.createMediaStreamSource(stream);
  const collector = new AudioWorkletNode(context, 'jarvos-collector');
  const chunks: Float32Array[] = [];
  collector.port.onmessage = (event: MessageEvent<Float32Array>) => {
    chunks.push(event.data);
  };
  source.connect(collector);

  const close = () => {
    source.disconnect();
    collector.disconnect();
    for (const track of stream.getTracks()) track.stop();
    void context.close();
  };
  return {
    stop: () => {
      close();
      return Promise.resolve(toPcm16(concat(chunks), context.sampleRate));
    },
    cancel: close,
  };
}
