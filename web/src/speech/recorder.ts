import { concat, toPcm16 } from '@/speech/pcm';

// Transfer roughly 40 ms per message instead of waking the UI for each 128-sample frame.
const WORKLET = `
class Collector extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(2048);
    this.offset = 0;
    this.port.onmessage = () => {
      this.flush();
      this.port.postMessage(null);
    };
  }
  flush() {
    if (!this.offset) return;
    this.port.postMessage(this.buffer.subarray(0, this.offset), [this.buffer.buffer]);
    this.buffer = new Float32Array(2048);
    this.offset = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      for (let i=0; i<channel.length; i++) {
        this.buffer[this.offset++] = channel[i];
        if(this.offset === this.buffer.length) this.flush();
      }
    }
    return true;
  }
}
registerProcessor('jarvos-collector', Collector);
`;

export interface Recording {
  stop: () => Promise<Int16Array<ArrayBuffer>>;
}

export async function record(
  signal: AbortSignal,
  level: (value: number) => void,
): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  let context: AudioContext | undefined;
  let collector: AudioWorkletNode | undefined;
  let done: (() => void) | undefined;
  const close = () => {
    signal.removeEventListener('abort', close);
    done?.();
    collector?.port.close();
    collector?.disconnect();
    for (const track of stream.getTracks()) track.stop();
    if (context && context.state !== 'closed') void context.close().catch(() => undefined);
  };
  try {
    signal.throwIfAborted();
    signal.addEventListener('abort', close, { once: true });
    context = new AudioContext();
    const rate = context.sampleRate;
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    try {
      await context.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    signal.throwIfAborted();
    const source = context.createMediaStreamSource(stream);
    collector = new AudioWorkletNode(context, 'jarvos-collector', { numberOfOutputs: 0 });
    const chunks: Float32Array[] = [];
    collector.port.onmessage = (event: MessageEvent<Float32Array | null>) => {
      const chunk = event.data;
      if (!chunk) {
        done?.();
        return;
      }
      chunks.push(chunk);
      let energy = 0;
      for (const sample of chunk) energy += sample * sample;
      level(Math.min(1, Math.sqrt(energy / chunk.length) * 6));
    };
    source.connect(collector);
    return {
      stop: async () => {
        try {
          await new Promise<void>((resolve) => {
            const timeout = setTimeout(resolve, 300);
            done = () => {
              clearTimeout(timeout);
              resolve();
            };
            collector?.port.postMessage('stop');
          });
          signal.throwIfAborted();
          return toPcm16(concat(chunks), rate);
        } finally {
          close();
        }
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
