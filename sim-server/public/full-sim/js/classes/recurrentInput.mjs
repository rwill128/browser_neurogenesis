// Generated from native-core/wasm/recurrent_input.wat. The small module
// travels with the offline edition. It never reads live weights or RNG state.
const bytecode = 'AGFzbQEAAAABCgFgBn9/f39/fwADAgEABQMBAAgHEQIGbWVtb3J5AgAEZ3JhZAAACpwDAZkDAwZ/BXsBfANAQQAhBwJAA0AgB0HAAGogA0sNASAAIAdqIQogASAGaiEJIAUhC/0MAAAAAAAAAAAAAAAAAAAAACEM/QwAAAAAAAAAAAAAAAAAAAAAIQ39DAAAAAAAAAAAAAAAAAAAAAAhDv0MAAAAAAAAAAAAAAAAAAAAACEPA0AgCf0KAwAhECAMIBAgCv0ABAD98gH98AEhDCANIBAgCv0ABBD98gH98AEhDSAOIBAgCv0ABCD98gH98AEhDiAPIBAgCv0ABDD98gH98AEhDyAJIARrIQkgCiADaiEKIAtBAWsiCw0ACyACIAdqIQggCCAM/QsEACAIIA39CwQQIAggDv0LBCAgCCAP/QsEMCAHQcAAaiEHDAALCwJAA0AgByADTw0BIAAgB2ohCiABIAZqIQkgBSELRAAAAAAAAAAAIREDQCARIAkrAwAgCisDAKKgIREgCSAEayEJIAogA2ohCiALQQFrIgsNAAsgAiAHaiAROQMAIAdBCGohBwwACwsgAiADaiECIAZBCGohBiAGIARJDQALCw==';

let cached;
export function recurrentInputKernel() {
    if (cached !== undefined) return cached;
    // A host may disable dynamic Wasm or lack SIMD. Keep the original
    // Float64 implementation in those environments.
    try {
        const bytes = Uint8Array.from(atob(bytecode), c => c.charCodeAt(0));
        const { memory, grad } = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
        cached = { scratch: new Float64Array(memory.buffer), grad };
    } catch {
        cached = null;
    }
    return cached;
}

// Stage complete sensor rows once, newest first. Each SIMD lane updates a
// different column and keeps the original sequence of products and sums.
export function accumulateInputs(kernel, batch, latest, start, history, target, width, hidden) {
    const { scratch, grad } = kernel;
    let cursor = start;
    for (let t = latest; t >= 0; t--) {
        const row = batch[t].state;
        if (row.length !== width) return false;
        scratch.set(row, cursor);
        cursor += width;
    }
    grad(start * 8, (history + latest * hidden) * 8, target * 8, width * 8, hidden * 8, latest + 1);
    return true;
}
