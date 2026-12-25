// 오디오 스레드에서는 샘플을 모아 넘기기만 한다. 계산은 워커가 한다.
class Capture extends AudioWorkletProcessor {
  constructor(o) {
    super()
    this.ch = o.processorOptions.channels
    this.size = 1024
    this.buf = Array.from({ length: this.ch }, () => new Float32Array(this.size))
    this.n = 0
    this.out = null
    this.port.onmessage = (e) => { this.out = e.data.port }
  }
  process(inputs) {
    const inp = inputs[0]
    if (!this.out) return true
    const len = inp[0] ? inp[0].length : 128
    for (let c = 0; c < this.ch; c++) {
      const src = inp[c] || inp[0]
      if (src) this.buf[c].set(src, this.n)
      else this.buf[c].fill(0, this.n, this.n + len)
    }
    this.n += len
    if (this.n >= this.size) {
      const send = this.buf
      this.out.postMessage(send, send.map((b) => b.buffer))
      this.buf = Array.from({ length: this.ch }, () => new Float32Array(this.size))
      this.n = 0
    }
    return true
  }
}
registerProcessor('capture', Capture)
