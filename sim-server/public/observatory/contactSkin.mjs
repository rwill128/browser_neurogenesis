// The colored membrane extends past the load-bearing core of a cell. At
// close range draw its rim between neighboring surfaces. This is optical
// only. Impact readings, contact halos and the motion come from physics.
export const surfaceDistance = `
float smoothGap(float a,float b) {
  float h=max(1.45-abs(a-b),0.);
  return min(a,b)-h*h/(4.*1.45);
}`;

// Accumulate one contribution per body, not one per cell. Overlapping
// cells in the same animal must still form a single unbroken membrane.
// Two base-64 digits let up to three surfaces sum at subpixel precision
// without float blending. In denser clumps the core clamp below still
// protects the organs. Blue measures solid coverage over narrow struts.
const contactFragment = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 pos;
in vec2 local;
flat in vec4 props;
flat in vec2 bounds;
uniform sampler2D cells;
out vec4 frag;
${surfaceDistance}
void main(){
  int kind=int(props.x);
  float gap=7.;
  if(kind==6) gap=length(local)-bounds.x/1.28;
  else if(kind==4 || kind==9 || kind==10) {
    for(int i=0; i<int(props.w); i++){
      vec3 p=texelFetch(cells,ivec2(i,int(props.z)),0).xyz;
      gap=smoothGap(gap,length(pos-p.xy)-p.z);
    }
  } else discard;
  float k=floor(1024.*clamp(3.-gap,0.,4.)+.5);
  frag=vec4(floor(k/64.)/255.,mod(k,64.)/255.,1.-smoothstep(-.38,.04,gap),0.);
}`;

export const contactShader = `
uniform sampler2D surfaces;
uniform bool compressSkin;
${surfaceDistance}
// Subtract this body's own field. With one neighbor the meeting line
// is equidistant from the two surfaces. Preserve a thin rim on each side.
float contactRim(float gap,float r,inout float d) {
  vec2 digits=texelFetch(surfaces,ivec2(gl_FragCoord.xy),0).rg;
  float total=dot(digits,vec2(64.,1.))*(255./1024.);
  float other=3.-max(0.,total-clamp(3.-gap,0.,4.));
  float seam=min(.56*(gap-other)+.60/camera.w,gap+.14*r);
  float w=smoothstep(1.2,3.6,camera.z)*(1.-smoothstep(1.9,2.95,other));
  float clip=seam-d;
  float h=max(0.,.46-abs(clip));
  d+=w*(max(0.,clip)+h*h/1.84);
  return w*smoothstep(-.45,.1,clip);
}`;

// Reuse the main pass's visible instances, camera, vertex layout and cell
// texture. No neighbor list, simulation readback or second scene traversal.
export function makeContactSkin(gl, link, main) {
  const program = link(contactFragment);
  gl.useProgram(program);
  const camera = gl.getUniformLocation(program, 'camera');
  const screen = gl.getUniformLocation(program, 'screen');
  gl.uniform1i(gl.getUniformLocation(program, 'cells'), 1);
  gl.useProgram(main);
  const enabled = gl.getUniformLocation(main, 'compressSkin');
  gl.uniform1i(gl.getUniformLocation(main, 'surfaces'), 4);
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const texture = gl.createTexture();
  const target = gl.createFramebuffer();
  const zero = new Float32Array(4);
  let width = 1,
    height = 1;
  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  return {
    begin(canvas, { x, y, z, w, h }, layer) {
      const close = layer === 0 && z > 1.2 && canvas.width <= limit && canvas.height <= limit;
      gl.uniform1i(enabled, close ? 1 : 0);
      if (!close) return false;
      if (width !== canvas.width || height !== canvas.height) {
        width = canvas.width;
        height = canvas.height;
        gl.activeTexture(gl.TEXTURE4);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.clearBufferfv(gl.COLOR, 0, zero);
      gl.useProgram(program);
      gl.uniform4f(camera, x, y, z, (z * width) / w);
      gl.uniform2f(screen, w, h);
      gl.disable(gl.DITHER);
      gl.blendFunc(gl.ONE, gl.ONE);
      return true;
    },
    finish() {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.DITHER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(main);
    },
  };
}
