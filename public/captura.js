// Roda na linha de áudio do navegador: entrega o som do microfone em blocos de 512 amostras.
registerProcessor('captura', class extends AudioWorkletProcessor {
  constructor() { super(); this.bloco = new Float32Array(512); this.n = 0; }
  process([[canal]]) {
    if (canal) for (const x of canal) {
      this.bloco[this.n++] = x;
      if (this.n === 512) { this.port.postMessage(this.bloco.slice()); this.n = 0; }
    }
    return true;
  }
});
