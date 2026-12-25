import type { Frame, Settings } from './worker'

export type Source = { kind: 'mic'; deviceId?: string } | { kind: 'file'; file: File } | { kind: 'test'; wave: 'sine' | 'pink' }
export interface Info { fs: number; channels: number; label: string; processing: string[]; latency: number | null }

/** 마이크·파일·테스트 신호를 워크릿으로 모아 워커에 넘긴다. 프로젝트 데이터와는 완전히 분리돼 있다. */
export class Engine {
  private ctx: AudioContext | null = null
  private stream: MediaStream | null = null
  private worker: Worker | null = null
  private media: HTMLAudioElement | null = null
  private url: string | null = null
  private wake: WakeLockSentinel | null = null
  private run = 0
  constructor(private on: { frame: (f: Frame) => void; ended: (why: string) => void }) {}

  get audio(): HTMLAudioElement | null { return this.media }

  async start(src: Source, settings: Settings): Promise<Info> {
    await this.stop()
    const run = this.run
    // iOS는 버튼을 누른 순간에 만들어야 소리가 켜진다
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    this.ctx = ctx
    void ctx.resume()
    const alive = () => { if (run !== this.run) throw new DOMException('취소됨', 'AbortError') }
    try {
      await ctx.audioWorklet.addModule(new URL('capture-worklet.js', document.baseURI).href)
      alive()
      let node: AudioNode
      let channels = 1
      let label = ''
      const processing: string[] = []
      if (src.kind === 'mic') {
        // 통화용 보정이 켜져 있으면 측정값이 왜곡된다
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: src.deviceId ? { exact: src.deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } },
        })
        if (run !== this.run) { stream.getTracks().forEach((t) => t.stop()); alive() }
        this.stream = stream
        const track = stream.getAudioTracks()[0]
        const s = track.getSettings()
        channels = Math.min(2, s.channelCount ?? 1)
        label = track.label || '마이크'
        if (s.echoCancellation) processing.push('에코 제거')
        if (s.noiseSuppression) processing.push('소음 제거')
        if (s.autoGainControl) processing.push('자동 Gain')
        track.onended = () => { if (run === this.run) void this.stop().then(() => this.on.ended('입력 장치가 분리됐거나 다른 앱이 가져갔습니다.')) }
        node = ctx.createMediaStreamSource(stream)
      } else if (src.kind === 'file') {
        this.url = URL.createObjectURL(src.file)
        const el = new Audio(this.url)
        this.media = el
        await new Promise<void>((ok, no) => { el.onloadedmetadata = () => ok(); el.onerror = () => no(new Error('이 파일은 재생할 수 없는 형식입니다.')) })
        alive()
        channels = 2
        label = src.file.name
        node = ctx.createMediaElementSource(el)
        node.connect(ctx.destination)
        el.onended = () => this.on.ended('')
        await el.play()
      } else {
        const buf = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate)
        const l = buf.getChannelData(0)
        if (src.wave === 'sine') for (let i = 0; i < l.length; i++) l[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / ctx.sampleRate)
        else {
          // Paul Kellet 필터로 만든 Pink Noise
          const b = [0, 0, 0, 0, 0, 0, 0]
          for (let i = 0; i < l.length; i++) {
            const w = Math.random() * 2 - 1
            b[0] = 0.99886 * b[0] + w * 0.0555179; b[1] = 0.99332 * b[1] + w * 0.0750759; b[2] = 0.969 * b[2] + w * 0.153852
            b[3] = 0.8665 * b[3] + w * 0.3104856; b[4] = 0.55 * b[4] + w * 0.5329522; b[5] = -0.7616 * b[5] - w * 0.016898
            l[i] = (b[0] + b[1] + b[2] + b[3] + b[4] + b[5] + b[6] + w * 0.5362) * 0.06
            b[6] = w * 0.115926
          }
        }
        buf.copyToChannel(l, 1)
        const s = ctx.createBufferSource()
        s.buffer = buf
        s.loop = true
        s.start()
        channels = 2
        label = src.wave === 'sine' ? '1kHz 사인파 -6dBFS' : 'Pink Noise'
        node = s
      }
      const cap = new AudioWorkletNode(ctx, 'capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: channels, channelCountMode: 'explicit', processorOptions: { channels } })
      const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      this.worker = worker
      worker.onmessage = (e: MessageEvent<Frame>) => { if (run === this.run) this.on.frame(e.data) }
      worker.onerror = () => { if (run === this.run) void this.stop().then(() => this.on.ended('분석 중 오류가 났습니다. 다시 시작해 주세요.')) }
      const link = new MessageChannel()
      worker.postMessage({ type: 'start', fs: ctx.sampleRate, channels, settings, port: link.port1 }, [link.port1])
      cap.port.postMessage({ port: link.port2 }, [link.port2])
      node.connect(cap)
      // 출력은 항상 무음이다. 연결해 두지 않으면 일부 브라우저가 처리를 멈춘다.
      cap.connect(ctx.destination)
      this.wake = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null
      return { fs: ctx.sampleRate, channels, label, processing, latency: ctx.baseLatency || null }
    } catch (e) {
      if (run === this.run) await this.stop()
      throw e
    }
  }
  settings(s: Settings): void { this.worker?.postMessage({ type: 'settings', settings: s }) }
  reset(): void { this.worker?.postMessage({ type: 'reset' }) }
  async stop(): Promise<void> {
    this.run++
    this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop() })
    this.media?.pause()
    if (this.url) URL.revokeObjectURL(this.url)
    this.worker?.terminate()
    void this.wake?.release().catch(() => {})
    const ctx = this.ctx
    this.stream = this.media = this.url = this.worker = this.wake = this.ctx = null
    if (ctx && ctx.state !== 'closed') await ctx.close()
  }
}

export function explain(e: unknown): string {
  const n = e instanceof DOMException ? e.name : ''
  if (n === 'NotAllowedError' || n === 'SecurityError') return '마이크 권한이 꺼져 있습니다. 브라우저 주소창의 사이트 설정에서 마이크를 허용한 뒤 다시 시작해 주세요.'
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return '마이크를 찾지 못했습니다. 장치 연결을 확인해 주세요.'
  if (n === 'NotReadableError') return '다른 앱이 마이크를 쓰고 있습니다. 그 앱을 닫고 다시 시작해 주세요.'
  return e instanceof Error ? e.message : '시작하지 못했습니다.'
}
