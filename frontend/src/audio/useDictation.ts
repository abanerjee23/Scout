import { useEffect, useRef, useState } from 'react';
import { api, type DemoSession } from '../api';

export function wav(chunks: Float32Array[], sampleRate: number): Blob {
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const samples = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) { samples.set(chunk, offset); offset += chunk.length; }
  const count = Math.min(60 * 16000, Math.floor(length * 16000 / sampleRate));
  const buffer = new ArrayBuffer(44 + count * 2), view = new DataView(buffer);
  const text = (at: number, value: string) => [...value].forEach((letter, index) => view.setUint8(at + index, letter.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true);
  view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, count * 2, true);
  for (let index = 0; index < count; index++) {
    const start = Math.floor(index * sampleRate / 16000), end = Math.min(length, Math.floor((index + 1) * sampleRate / 16000));
    let sum = 0;
    for (let cursor = start; cursor < end; cursor++) sum += samples[cursor];
    const value = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
    view.setInt16(44 + index * 2, value * (value < 0 ? 32768 : 32767), true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export default function useDictation(session: DemoSession, active: boolean, onText: (text: string) => void) {
  const [available, setAvailable] = useState(false);
  const [state, setState] = useState<'idle' | 'starting' | 'recording' | 'transcribing'>('idle');
  const [seconds, setSeconds] = useState(0), [error, setError] = useState('');
  const generation = useRef(0), chunks = useRef<Float32Array[]>([]);
  const media = useRef<MediaStream | null>(null), context = useRef<AudioContext | null>(null);
  const processor = useRef<AudioWorkletNode | null>(null), abort = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null), limit = useRef<ReturnType<typeof setTimeout> | null>(null);

  function release() {
    if (timer.current) clearInterval(timer.current);
    if (limit.current) clearTimeout(limit.current);
    media.current?.getTracks().forEach(track => track.stop()); media.current = null;
    if (processor.current) { processor.current.port.onmessage = null; processor.current.disconnect(); processor.current = null; }
    if (context.current) { void context.current.close().catch(() => {}); context.current = null; }
  }
  function cancel() { generation.current++; abort.current?.abort(); release(); chunks.current = []; setState('idle'); setSeconds(0); }
  useEffect(() => {
    const controller = new AbortController();
    api<{ available: boolean }>('/voice/status', { signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) setAvailable(value.available && !!navigator.mediaDevices?.getUserMedia && !!window.AudioWorkletNode);
    }).catch(() => {});
    return () => { controller.abort(); generation.current++; abort.current?.abort(); release(); chunks.current = []; };
  }, [session.profile.id]);
  useEffect(() => { if (!active) cancel(); }, [active]);

  async function stop() {
    if (!context.current) return;
    const current = generation.current, rate = context.current.sampleRate;
    release(); setState('transcribing');
    const body = wav(chunks.current, rate); chunks.current = [];
    const controller = new AbortController(); abort.current = controller;
    try {
      const result = await api<{ text: string }>('/voice/transcriptions', { method: 'POST', csrf: session.csrfToken, body, signal: controller.signal });
      if (current === generation.current) onText(result.text);
    } catch (problem) { if (current === generation.current) setError(problem instanceof Error ? problem.message : 'Dictation failed. Try again.'); }
    finally { if (current === generation.current) setState('idle'); }
  }
  async function start() {
    if (state !== 'idle') return;
    const current = ++generation.current;
    setState('starting'); setError(''); setSeconds(0); chunks.current = [];
    try {
      const audio = new AudioContext(); context.current = audio;
      await audio.resume();
      if (current !== generation.current) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      if (current !== generation.current) { stream.getTracks().forEach(track => track.stop()); return; }
      media.current = stream;
      await audio.audioWorklet.addModule(new URL('./recorder.worklet.js', import.meta.url));
      if (current !== generation.current) return;
      const node = new AudioWorkletNode(audio, 'dictation-recorder'); processor.current = node;
      node.port.onmessage = event => { if (current === generation.current && chunks.current.length < Math.ceil(audio.sampleRate * 60 / 2048)) chunks.current.push(event.data); };
      audio.createMediaStreamSource(stream).connect(node); node.connect(audio.destination);
      stream.getAudioTracks()[0].onended = () => { if (current === generation.current) { cancel(); setError('Microphone disconnected. Try again.'); } };
      setState('recording'); const began = Date.now();
      timer.current = setInterval(() => setSeconds(Math.min(60, Math.floor((Date.now() - began) / 1000))), 500);
      limit.current = setTimeout(() => void stop(), 60000);
    } catch (problem) {
      if (current !== generation.current) return;
      release(); setState('idle');
      setError(problem instanceof DOMException && problem.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in your browser or type instead.' : 'Could not start the microphone. Try again or type instead.');
    }
  }
  return { available, state, seconds, error, start, stop, cancel };
}
