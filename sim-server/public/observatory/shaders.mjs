import { affinityShader } from './affinityDraw.mjs';
import { DEPLOYED } from '../full-sim/js/engine/filterShape.mjs';
import { DEFENSE, LOSS, lightColors } from './biteLight.mjs';
import { contactShader } from './contactSkin.mjs';
import { linkShader } from './linkDraw.mjs';
import { remnantShader } from './remnantDraw.mjs';
import { embeddedShader } from './embeddedDraw.mjs';
import { reservoirShader } from './reservoirDraw.mjs';
import { nectarShader } from './nectarDraw.mjs';
import { shoreShader } from './shoreDraw.mjs';
import { dyeShader } from './dyeField.mjs';
import { ABUNDANCE_LAYER, abundanceShader } from './abundance.mjs';
import { LIGHT_FOOD_LAYER, lightFoodShader } from './lightFoodLayer.mjs';

// Stops in the recorded fourth-root scale. Use the same linear segments
// for Canvas and the shader, with no per-frame normalization.
export const TRACE_LAYER = 11;
export const traceRamp = [
  [0, 6, 18, 37], [.16, 13, 52, 73], [.38, 9, 101, 102],
  [.60, 56, 165, 142], [.80, 216, 201, 130], [1, 255, 241, 197],
];
const traceGradient = traceRamp.map(([at, r, g, b], i) => {
  const rgb = `vec3(${r}.,${g}.,${b}.)/255.`;
  if (!i) return `vec3 c=${rgb};`;
  const from = traceRamp[i-1][0];
  return `c=mix(c,${rgb},clamp((value-${from.toFixed(2)})/${(at-from).toFixed(2)},0.,1.));`;
}).join('\n  ');
// All primitives share a single instanced quad. The long axis of a stroke
// points along a live spring or swimmer, never a pre-rendered body outline.
export const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 rect;
layout(location=1) in vec4 tint;
layout(location=2) in vec4 data;
uniform vec4 camera;
uniform vec2 screen;
uniform highp sampler2D cells;
flat out vec4 impact;
out vec2 local;
out vec2 pos;
flat out vec4 color;
flat out vec4 props;
flat out vec2 bounds;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  local = corner * rect.zw;
  bounds = rect.zw;
  // Bodies need no rotation, so their angle can address the contact
  // in this very batch, including the right periodic image of a limb.
  bool body = data.x==4. || data.x==9. || data.x==10.;
  float a = body ? 0. : data.y;
  impact = vec4(0.);
  if (body && data.y>=1.) {
    int index=int(data.y-1.) / 4;
    if(index<int(data.w))
      impact=vec4(texelFetch(cells,ivec2(index,int(data.z)),0).xyz,data.y);
  }
  pos = rect.xy + mat2(cos(a),sin(a),-sin(a),cos(a)) * local;
  vec2 clip = (pos - camera.xy) * camera.z / screen * 2.;
  gl_Position = vec4(clip.x,-clip.y,0.,1.);
  color = tint;
  props = data;
}`;

export const fragment = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 local;
in vec2 pos;
flat in vec4 color;
flat in vec4 props;
flat in vec2 bounds;
flat in vec4 impact;
out vec4 frag;
uniform sampler2D ecology;
uniform sampler2D chemistry;
uniform sampler2D cells;
uniform sampler2D shells;
uniform sampler2D coatings;
uniform float shellScale;
uniform vec4 camera;
uniform vec2 tank;
uniform float time;
uniform float waterDimmer;
uniform sampler2D skyMap;
uniform bool localSky;
uniform int layer;
uniform bool detailMap;
uniform bool archipelago;
uniform bool periodic;
uniform bool hasFoodTrace;
${contactShader}
${abundanceShader}
${lightFoodShader}
${dyeShader}
float hash(vec2 p) {
  vec3 p3 = fract(p.xyx*vec3(.1031,.1030,.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float band(float x, float width, float aa) { return 1.-smoothstep(width,width+aa,abs(x)); }
// Use an integral number of noise cells per period so the water texture
// does not flash or acquire a straight crease when the camera crosses zero.
float seaNoise(vec2 uv, float frequency, float phase) {
  vec2 size=max(vec2(1.),round(tank*frequency));
  vec2 p=uv*size+phase, i=mod(floor(p),size), j=mod(i+1.,size);
  vec2 f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(vec2(j.x,i.y)),f.x),mix(hash(vec2(i.x,j.y)),hash(j),f.x),f.y);
}
float grain(vec2 p, float frequency, float phase, float radius) {
  vec2 size=max(vec2(1.),round(tank*frequency));
  p=(periodic ? p/tank*size : p*frequency)+phase;
  vec2 i=floor(p);
  if(periodic) i=mod(i,size);
  vec2 d=fract(p)-vec2(.15+.7*hash(i),.15+.7*hash(i+39.));
  float f=hash(i+5.);
  return (1.-smoothstep(0.,radius*(.3+f), length(d)))*f;
}
${shoreShader}
vec3 traceWater(float value) {
  ${traceGradient}
  // Thin isolines only where the gradient is resolved. Empty water and
  // quantized plateaus stay flat, even under very high magnification.
  float level=value*8.;
  float change=fwidth(level);
  float line=band(fract(level+.5)-.5,.008,.006+change);
  float detail=smoothstep(.002,.025,change)*(1.-smoothstep(.18,.55,change));
  return c+vec3(.075,.105,.085)*line*detail*smoothstep(.01,.09,value);
}
vec3 water() {
  vec2 uv = pos/tank;
  if(layer==${ABUNDANCE_LAYER}){
    vec3 c=abundanceColor(uv);
    vec2 edge=min(pos,tank-pos);
    if(!periodic && min(edge.x,edge.y)<0.) return vec3(.012,.020,.041);
    return detailMap ? c*.35 : c;
  }
  vec4 field = texture(ecology, uv);
  if(layer==${TRACE_LAYER} && hasFoodTrace) return traceWater(field.b);
  if(layer==${LIGHT_FOOD_LAYER}){
    if(!periodic && any(lessThan(min(pos,tank-pos), vec2(0.)))) return vec3(.012,.020,.041);
    vec3 c=lightFoodColor(field.r, texture(abundanceMap, uv)[dietGroup]);
    return detailMap ? c*.4 : c;
  }
  vec4 chemicals=texture(chemistry,uv);
  if(layer==5){
    if(!periodic && any(lessThan(min(pos,tank-pos), vec2(0.)))) return vec3(.012,.020,.041);
    return dyeWater(chemicals.rgb);
  }
  vec2 p=pos*.013;
  float n=periodic ? seaNoise(uv,.013,field.a*.46) : noise(p + field.a*.46);
  float fog=periodic ? .55*n+.30*seaNoise(uv,.013*2.4,n)+.15*seaNoise(uv,.013*5.2,-n)
                     : .55*n+.30*noise(p*2.4+n)+.15*noise(p*5.2-n);
  // Dim only ambient water and relief. The red channel already measures
  // irradiance including the current sky, manual controls and reef shadows.
  float ambient = layer==0 ? 1.-(localSky ? texture(skyMap,uv).a : waterDimmer) : 1.;
  vec3 col=(vec3(.013,.031,.071)+vec3(.012,.076,.115)*fog)*ambient;
  col+=vec3(.001,.067,.070)*field.r*field.g;
  col+=vec3(.037,.019,.081)*smoothstep(.3,.78,1.-field.r)*ambient;
  col+=vec3(.02,.062,.095)*field.a;
  col += mix(vec3(.01,.128,.102),vec3(.008,.004,.043),chemicals.a)*ambient;
  // At ocean scale read the relief first. Depth defines the shelf, while
  // illumination and local nutrient depletion change its colour separately.
  if(archipelago && layer==0) {
    float shelf = 1.-chemicals.a;
    vec3 deep = vec3(.013,.030,.094)+vec3(.011,.031,.051)*fog;
    vec3 shoal = mix(vec3(.048,.26,.36),vec3(.080,.415,.407),field.g);
    vec3 chart = mix(deep,shoal,smoothstep(.02,.88,shelf))*ambient;
    chart += vec3(.162,.077,.014)*field.r + vec3(.02,.055,.060)*field.a;
    col = mix(chart,col,smoothstep(.16,.95,camera.z));
  }
  float grounded=0.;
  if(tidelands) col=shoreline(uv,col,field.r,ambient,fog,grounded);
  // Through R130 the blue channel stored the pre-summed dye value.
  float dye=hasFoodTrace ? dot(chemicals.rgb,vec3(1.)) : field.b;
  col = mix(col,chemicals.rgb,clamp(dye*.79,0.,.79));
  col+=(1.-grounded)*vec3(.34,.63,.68)*(grain(pos,.073,time*.013,.065)*.42+grain(pos,.207,0.,.115)*.21);
  col+=(1.-grounded)*vec3(.22,.44,.55)*grain(pos,.041,sin(time*.145)*.065,.080)*.27;
  if(layer==6) {
    col = mix(vec3(.031,.27,.27),vec3(.028,.027,.11),chemicals.a);
    // Isobaths spaced by one tenth of relative depth. Suppress unresolved
    // bands on steep slopes and quantized plateaus at very high zoom.
    float level=chemicals.a*10.;
    float change=fwidth(level);
    float contour=abs(fract(level+.5)-.5);
    col+=vec3(.075,.19,.22)*(1.-smoothstep(.025,.026+change,contour))
        *smoothstep(.001,.016,change)*(1.-smoothstep(.25,.65,change));
  }
  if(layer==7) col = mix(vec3(.045,.13,.175),vec3(.017,.045,.085),chemicals.a);
  if(layer==1) col = mix(vec3(.032,.034,.11),vec3(.50,.36,.103),field.r);
  if(layer==2) col = mix(vec3(.03,.014,.08),vec3(.021,.35,.29),field.g);
  if(layer==3) col = mix(vec3(.02,.03,.076),vec3(.18,.47,.79),field.a);
  // Faint contour lines in diagnostic layers only.
  if(layer>0 && layer<4) {
    float v=(layer==1 ? field.r : layer==2 ? field.g : field.a)*8.;
    col+=.055*band(fract(v)-.5,.016,.045);
  }
  col+=(hash(gl_FragCoord.xy)-.5)*.020;
  vec2 edge = min(pos,tank-pos);
  if (!periodic && min(edge.x,edge.y)<0.) col=vec3(.012,.020,.041);
  return col;
}
// Normalized to the live radius. Fine structure appears only when it is
// resolved by the display. These are visual encodings of actual node types.
float disk(float q, float r, float a) {
  return 1. - smoothstep(r-a,r+a,q);
}
${nectarShader}
vec3 organ(vec2 p, float type, float q, float ar, float detail, float sense, vec2 axis) {
  vec3 black = vec3(.025,.045,.105);
  float glow = .5-.28*p.y-.34*p.x;
  vec3 c;
  if(type==6.) {
    // This is the last bearing sampled by the eye. No target leaves
    // the lens centered. It is not a reconstructed ray to a moving object.
    bool acquired = sense>.05;
    float angle = (sense-.5)*8.37758041;
    vec2 iris = p - (acquired ? vec2(cos(angle), sin(angle))*.265 : vec2(0.));
    float e=length(iris);
    c=mix(vec3(.26,.64,.74),vec3(.89,1.,1.),glow+.26);
    if(!acquired) c*=vec3(.72,.83,.9);
    c=mix(c,vec3(.042,.40,.56)+vec3(.10,.15,.21)*glow,disk(e,.515,ar));
    c+=vec3(.18,.40,.33)*band(e-.445,.01,ar)*smoothstep(-.42,.45,iris.y);
    c=mix(c,black*.45,disk(e,acquired?.38:.3,ar));
    c+=vec3(.83,.95,.93)*disk(length(iris+vec2(.145,.165)),.115,ar)*detail;
    return c;
  }
  vec2 u = vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x)));
  if(type==2.) {
    // Paired lamellae are oriented in the body, with no clock rotation.
    float leaf=length(u*vec2(.9,1.13));
    vec3 green=mix(vec3(.36,.76,.16),vec3(.91,1.,.55),glow);
    float folds=band(abs(u.y+.11*u.x*u.x)-.18+.16*u.x*u.x,.071,ar);
    float stacks=.5+.5*cos(23.*u.x+3.*u.y);
    vec3 pigment=mix(vec3(.025,.25,.16),green,.12+.29*glow+.19*stacks+folds*.51);
    c=mix(green,pigment,detail);
    c=mix(vec3(.06,.27,.18),c,disk(leaf,.72,ar));
    c+=vec3(.29,.52,.25)*band(leaf-.69,.018,ar)*detail*glow;
  } else if(type<0. && layer==0) {
    // Passive thorns have an ivory socket with a dark diamond. Violet
    // appears only while the cell has venom to inject.
    float load=clamp((sense-.1)/.75,0.,1.);
    c=mix(vec3(1.,.94,.80),vec3(.73,.33,1.),smoothstep(0.,.4,load));
    c*=.78+.42*glow;
    float cut=abs(p.x)*1.65+abs(p.y);
    c=mix(c,vec3(.21,.14,.28),disk(cut,.54,ar)*detail);
    c+=vec3(.55,.32,.74)*disk(cut,.34*load,ar)*detail*load;
    c+=vec3(.12,.17,.22)*band(q-.67,.052,ar)*detail;
  } else if(type==0. && layer==0) {
    // At colony scale keep the entire center scarlet. The dark ridge and
    // pale feeding flash emerge only when they resolve inside the disk.
    c=vec3(1.,.251,.333);
    c*=1.-.25*(1.-glow)*detail;
    c+=vec3(.18,.15,.08)*band(q-.62,.03,ar)*detail*glow;
    c=mix(c,vec3(.55,.016,.115),band(q-.46,.04,ar)*detail);
    c=mix(c,vec3(1.,.57+.40*sense,.57+.29*sense),disk(q,.18+.17*sense,ar)*detail);
    c+=vec3(.17,.33,.30)*disk(length(p+vec2(.145,.19)),.11,ar)*detail;
  } else if(type==0.) {
    // Solid red center, distinct from a mouth even in grayscale. The
    // selected body's measured tooth projection is drawn by drawFangs.
    float core=.29+.16*sense;
    c=mix(vec3(.73,.045,.15),vec3(1.,.36,.26),glow+.16);
    c+=vec3(.36,.20,.11)*band(q-.68,.035,ar)*detail;
    c=mix(c,vec3(.53,.025,.12),disk(q,core+.085,ar));
    c=mix(c,vec3(1.,.71+.22*sense,.54+.31*sense),disk(q,core,ar));
    c+=vec3(.16,.33,.31)*disk(length(p+vec2(.09,.11)),.14,ar)*detail;
  } else if(type==1.) {
    c=mix(vec3(1.,.51,.16),vec3(1.,.91,.49),glow);
    float inner=.41+.14*sense;
    c=mix(c,black*.5,disk(q,inner,ar));
    c+=vec3(.31,.24,.1)*band(q-inner-.04,.025,ar);
    float cilia=.5+.5*cos(13.*atan(u.y,u.x)+q*4.);
    c*=1.-.32*detail*band(q-.64,.11,ar)*cilia;
  } else if(type==3.) {
    vec3 purple=mix(vec3(.32,.092,.70),vec3(.8,.54,1.),glow);
    float rays=.5+.5*cos(6.*atan(u.y,u.x)+q*4.);
    c=purple+vec3(.32,.27,.45)*rays*rays*detail*max(0.,1.-q);
    c+=vec3(.29,.19,.4)*band(q-.46+.049*rays,.025,ar)*detail;
    c=mix(c,vec3(.99,.84,1.),disk(q,sense>.5?.39:.24,ar));
    c=mix(c,vec3(.55,.2,.87),disk(q,.17,ar)*detail*step(.5,sense));
  } else if(type==4.) {
    float d=min(length(u-vec2(.26,.16)),min(length(u-vec2(-.28,.12))*.8,length(u-vec2(.04,-.34))*1.2));
    c=mix(vec3(.92,.31,.65),vec3(1.,.60,.83),glow);
    c=mix(c,vec3(.48,.068,.29)+vec3(.52,.21,.28)*sense,detail*.95);
    c+=vec3(.58,.36,.47)*disk(d,.22,ar)*detail;
    c+=vec3(.38,.31,.4)*band(d-.218,.018,ar)*detail;
  } else if(type==5. || type==7.) {
    // Align the actuator with the recorded water impulse when nonzero.
    if(sense>.05) {
      float a=(sense-.5)*8.37758041;
      u=mat2(cos(a),-sin(a),sin(a),cos(a))*p;
    }
    if(type==5.) {
      float fiber=abs(u.y+.12*u.x)-.18+.12*u.x-.21*u.x*u.x;
      float strands=band(fiber,.069,ar)+.36*band(fiber-.17,.03,ar);
      c=mix(vec3(.34,.89,.76),vec3(.018,.24,.27)+glow*vec3(.08,.28,.27),detail);
      c+=vec3(.39,.84,.69)*strands*detail*(1.-.55*q);
    } else {
      float canal=band(u.y,.105+.30*max(0.,u.x),ar)*smoothstep(-.2,.27,u.x)*step(.05,sense);
      c=mix(vec3(.16,.28,.72),vec3(.47,.81,1.),glow);
      c=mix(c,vec3(.015,.086,.22),disk(q,.39,ar));
      c+=vec3(.47,.81,.95)*max(.74*canal,band(q-.45,.049,ar)*(.40+.50*glow))*detail;
      c+=vec3(.16,.29,.64)*disk(q,.18,ar);
    }
  } else if(type==10.) {
    // Two amber lobes face along the actual ground push. Keep the
    // resting pad distinct from both a mouth and a planted gripper.
    bool pushing=sense>.05;
    if(pushing) {
      float a=(sense-.5)*8.37758041;
      u=mat2(cos(a),-sin(a),sin(a),cos(a))*p;
    }
    float toe=length(vec2((u.x-.02)*.365,abs(u.y)-.278+.13*u.x));
    vec3 pad=mix(vec3(1.,.67,.27),vec3(1.,.85,.47),pushing?1.:0.);
    c=mix(pad,vec3(.33,.117,.07),detail);
    c=mix(c,pad*(.87+.36*glow),disk(toe,.197,ar)*detail);
    c+=vec3(.24,.16,.06)*band(toe-.17,.026,ar)*glow*detail;
  } else {
    // Opposite curved fibers mark the sign of the field.
    bool pull=type==8.;
    vec3 pigment=pull?vec3(1.,.67,.42):vec3(.85,.90,1.);
    float d=abs(abs(u.x)-.345+(pull?-1.:1.)*(u.y*u.y-.065)*1.13);
    float fibers=band(d,.066,ar)+.28*band(d-.16,.028,ar);
    fibers*=1.-smoothstep(.23,.6,abs(u.y));
    c=mix(pigment,vec3(.09,.09,.16)+pigment*(glow*.32+.12*sense),detail);
    c+=pigment*(.54+.27*sense)*fibers*detail;
    c+=pigment*.44*disk(q,.095+.03*sense,ar)*detail;
  }
  return c;
}
// A smooth union follows the live cells. Glass is tinted by inherited
// form. The dark internal boundary sits on the physical cell radius.
const vec3 strikeColors[4] = vec3[4](${lightColors.map(hex =>
  'vec3(' + [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)+'.').join(',') + ')/255.').join(',')});
vec4 membrane(float aa) {
  float gap=7., d=1000., q=1000., other=1000., code=0., r=1.;
  int nearest=0;
  vec2 v=vec2(0.), slope=vec2(0.);
  for(int i=0; i<int(props.w); i++) {
    vec4 cell=texelFetch(cells,ivec2(i,int(props.z)),0);
    vec2 localPoint=pos-cell.xy;
    float l=length(localPoint);
    if(compressSkin) gap=smoothGap(gap,l-cell.z);
    // Pull the decorative skin back around the socket. At a distance
    // keep the uninterrupted silhouette. The physical disk never changes.
    float socket=layer==0 && cell.w<1. ? smoothstep(.84,1.5,camera.z) : 0.;
    float s=l-cell.z*(1.54-.38*socket);
    float h=max(2.20-abs(d-s),0.);
    // Blend normals across the same live union as the silhouette.
    slope=mix(slope,localPoint,clamp(.5+(d-s)/4.4,0.,1.));
    d=min(d,s)-h*h/8.80;
    float radius=l/cell.z;
    other=min(other,max(q,radius));
    if(radius<q){q=radius;v=localPoint/cell.z;code=cell.w;r=cell.z;nearest=i;}
  }
  float boundary=0.;
  if(compressSkin) boundary=contactRim(gap,r,d);
  vec3 ink=color.rgb;
  float flash=0., block=0., loss=0.;
  vec3 tone=vec3(0.);
  if(impact.w>0.) {
    float age=fract(impact.w);
    float radius=length(pos-impact.xy)/max(impact.z,1.5);
    float front=max(0.,1.-abs(radius-12.*age)/4.);
    flash=(1.-age)*(.62*max(0.,1.-radius/9.)+.36*front);
    int eventCode=int(impact.w)-1;
    int role=eventCode&3;
    tone=strikeColors[role];
    if(role==${DEFENSE} || role==${LOSS}) {
      // Let the hit fade at the join with another cell instead of
      // painting a hard dividing line across the shared membrane.
      if(nearest==eventCode/4) {
        float localHit=flash*smoothstep(0.,.34,other-q);
        if(role==${DEFENSE}) block=localHit;
        else loss=localHit;
      }
      flash*=1.-.80*shellScale;
    }
    ink=mix(ink,tone,flash);
  }
  float px=d*camera.z;
  float glass=1.-smoothstep(-aa,aa,d);
  float detail=max(shellScale,smoothstep(.24,.94,camera.z));
  if(detail==0.) return vec4(ink,glass);
  // Keep diagnostic colors tied to the legends, including at close range.
  bool keyed = layer==4 || layer==7 || layer==${ABUNDANCE_LAYER};
  float ar=min(.6,aa/r);
  float near=smoothstep(3.6,10.,r*camera.w);
  float rim=band(d,.072,aa*.97);
  float light=clamp(.5-(slope.x+slope.y)*.146,0.,1.);
  float roll=exp(-abs(d)*1.65);
  float sheen=smoothstep(.64,1.,light);
  vec3 c=ink*(.315+.31*light+.18*roll);
  c+=ink*(.13*sheen+.10*noise(slope*3.2))*near;
  c=mix(c,ink*.96+vec3(.105),rim*.93);
  c+=vec3(.23,.34,.34)*roll*sheen*near;
  c+=ink*.18*band(d+.39,.039,aa*.73)*near;
  c=mix(c,vec3(.024,.053,.10)+ink*(.095+.24*light),disk(q,.99,ar)*.73);
  c+=vec3(.22,.32,.34)*band(q-1.,.014,ar*.65)*near*(.23+.64*light);
  if(!keyed && q<.9+ar) {
    // Orient non-directional structures relative to the body.
    vec2 dir=local-v*r;
    vec2 axis=dot(dir,dir)>.0001 ? normalize(dir) : vec2(1.,0.);
    vec3 core=organ(v,floor(code),q,ar,near,fract(code),axis);
    core*=1.-.25*q*q;
    core+=vec3(.087,.12,.11)*smoothstep(.50,.93,-v.x-v.y);
    c=mix(c,core,disk(q,.795,ar+.064*near));
    c+=vec3(.22,.29,.27)*band(q-.78,.018,ar)*near*smoothstep(.48,1.,-v.x-v.y);
  }
  float glow=exp(-max(0.,d)*.93)*(1.-boundary);
  // Real intake is a body-level observation. Do not assign it to a
  // particular predator or eater without knowing where transfer occurred.
  if(keyed) c=mix(ink,c,.34*near);
  else c+=vec3(.66,.35,.08)*color.a*glass*(.10+.85*roll);
  // Project the real coating onto its cell's share of the gel. Use the
  // compressed outer membrane, so the blue stops where two bodies meet.
  // The organ stays identifiable even under a fully grown shell.
  if(shellScale>0. && q>.50 && d<aa) {
    vec4 film=texelFetch(shells,ivec2(nearest,int(props.z)),0);
    float coat=sqrt(film.r), hit=film.g, patchMean=-1.;
    if(hit>=2.) {
      patchMean=mod(hit,2.);
      hit=(floor(hit*.5)-1.)/255.;
    }
    if(film.a>0.) {
      // World-space angle in turns. The stored bearing is the center of
      // section zero. Only the last worn arc receives the copper highlight.
      float a=atan(v.y,v.x)*.15915494309-(film.b-.5);
      float bearing=a*32.+.5;
      int sector=int(floor(bearing)) & 31;
      int cellOffset=int(props.z)*1024+nearest*32+sector;
      int stride=textureSize(coatings,0).x;
      coat=sqrt(texelFetch(coatings,ivec2(cellOffset%stride,cellOffset/stride),0).r);
      if(mod(bearing-film.r,32.)>=film.a) hit=0.;
      else if(patchMean>=0.) coat=sqrt(patchMean);
    }
    if(coat>0.) {
      // Thin deposits are common. Distinguish a trace from a bare patch
      // while leaving thickness visible in the breadth of the inner bevel.
      float strength=coat*(3.-coat*(3.-coat));
      float gel=smoothstep(.50,.84,q);
      float gloss=clamp(.49-.24*v.y-.19*v.x,0.,1.);
      float depth=smoothstep(.79,1.48,q);
      float bevel=band(q-.95,.038+.13*coat,ar*.67);
      vec3 blue=mix(vec3(.022,.105,.51),vec3(.052,.44,1.),.25+.50*depth+.25*gloss);
      blue+=vec3(.035,.14,.24)*coat;
      blue+=vec3(.08,.21,.28)*bevel*(.6+.4*gloss);
      // The specular edge follows the soft silhouette. The material
      // highlight inside it follows the physical cell's radius.
      float lip=band(d+.10*r,.036*r,aa*.74)*smoothstep(.98,1.27,q);
      float ice=band(q-.988,.022+.019*coat,ar*.55);
      blue=mix(blue,vec3(.66,.94,1.),max(ice,lip)*near*(.18+.75*gloss*gloss));
      // Thick material fills the gel with blue. A thin layer leaves
      // more inherited color showing through the outermost glass.
      float veil=mix(strength,coat,depth*.66);
      float opacity=shellScale*gel*veil*(1.-.65*rim);
      c=mix(c,blue,opacity);
      if(block>0.) {
        // Light surviving material all around the struck organ. A gap
        // does not light up, even on the hit that just stripped it.
        float edge=1.-smoothstep(1.07,1.55,q);
        float amount=gel*shellScale*block*edge;
        vec3 glint=mix(vec3(.01,.47,1.),vec3(.71,.96,1.),.23*gloss+.67*bevel);
        c=mix(c,glint,min(.90,amount*1.12));
        c+=vec3(.19,.43,.68)*amount*(.20+lip+ice+.48*gloss);
      }
    }
    // Only a measured transfer can put the coral wash on this cell.
    if(loss>0.) {
      float strength=loss*shellScale*smoothstep(.54,.87,q);
      vec3 coral=mix(vec3(1.,.125,.05),vec3(1.,.72,.46),.72*rim+.20*sheen);
      c=mix(c,coral,.88*strength);
    }
    if(hit>0.) {
      float arc=fract(atan(v.y,v.x)*1.27323954);
      float fleck=band(q-.875,.106,ar*.66);
      if(film.a==0.) fleck*=band(arc-.5,.18,.09);
      else {
        // A cut reveals the original pigment immediately. Copper recedes
        // with the recorded wear time, even when the last layer broke.
        float scar=smoothstep(.56,.80,q)*(.50+.31*rim);
        if(coat==0.) c=mix(c,vec3(.22,.024,.054),scar*shellScale);
        fleck=max(fleck,scar);
      }
      vec3 wear=coat>0. ? vec3(1.,.43,.24) : vec3(1.,.14,.045);
      c=mix(c,wear,hit*fleck*shellScale);
    }
  }
  vec4 result=mix(vec4(ink,glass),vec4(c,max(glass*.90+rim*.08,glow*.27)),detail);
  // Keep the anatomy recognizable inside the flash. Only the membrane
  // brightens fully, leaving the contrast of the surviving armor intact.
  if(flash>0.) {
    float light=flash*smoothstep(.80,1.42,q);
    result.rgb+=light*(.68*tone+vec3(.13));
    result.a=max(result.a,light*.68*exp(-max(0.,d)*.9));
  }
  if(props.x==9.) {
    float marker=band(px-2.3,.42,aa*camera.z);
    result=mix(result,vec4(mix(vec3(.021,.04,.066),vec3(.84,1.,.96),marker),.92),
               band(px-2.2,1.16,aa*camera.z));
  }
  return result;
}
void main() {
  float aa=.88/camera.w;
  int kind=int(props.x);
  if(periodic && any(greaterThan(abs(pos-camera.xy),tank*.5))) {
    if(kind!=0) discard;
    frag=vec4(.012,.020,.041,1.); return;
  }
  if(kind==0){ frag=vec4(water(),1.); return; }
  float d=length(local);
  ${linkShader}
  ${affinityShader}
  ${remnantShader}
  ${embeddedShader}
  ${reservoirShader}
  if(kind==36) {
    // The three ivory pads indicate current traction, never a gait phase.
    vec2 p=local/props.z;
    float edge=.62*aa/props.z;
    float r=min(length(vec2(abs(p.x)-.52,p.y-1.07)),length(p-vec2(0.,1.21)));
    vec3 pads=mix(vec3(.26,.18,.15),vec3(1.,.945,.75),disk(r,.155,edge));
    frag=vec4(pads,disk(r,.258,edge)*color.a);
    return;
  }
  if(kind==35) {
    frag=nectar(local/props.z,props.w,.7*aa/props.z);
    frag.a*=color.a;
    return;
  }
  if(kind==29) {
    // Damaged spring. Leave one continuous fiber between the four
    // curling ends. Their recession follows material loss, not a clock.
    float wear=props.w, u=abs(local.x)/bounds.x, y=abs(local.y)/props.z;
    float edge=.74*aa/props.z, side=sign(local.x*local.y);
    float cut=.14+.21*wear+.11*side+.04*sign(local.x);
    float t=clamp((.93-u)/(.93-cut),0.,1.);
    float tip=.32+.07*u+t*t*(.25+wear*(.97-.24*side));
    float thread=abs(y-tip);
    float taper=max(.43*edge,.39-.30*t*t);
    float torn=disk(thread,taper,edge)*smoothstep(cut-aa/bounds.x,cut+aa/bounds.x,u);
    float waist=max(.54*edge,.5-.42*wear+.16*u*u);
    float spine=disk(y,waist,edge);
    float sheen=band(local.y/props.z+.4*waist,.026,edge);
    vec3 vital=mix(vec3(.96,.55,.24),vec3(1.,.9,.66),sheen);
    vec3 ink=mix(vec3(.13,.04,.09),vital,spine);
    vec3 ends=mix(color.rgb*.65,vec3(1.,.26,.15),smoothstep(.1,.57,t));
    ends=mix(ends,vec3(1.,.83,.48),t*t*t);
    ends+=.19*disk(thread,taper*.38,edge);
    ink=mix(ink,ends,torn);
    float cover=max(disk(y,waist+.25+.19*u,edge+.15),torn)*(1.-smoothstep(.63,.94,u));
    if(compressSkin) cover*=1.-.80*texelFetch(surfaces,ivec2(gl_FragCoord.xy),0).b;
    frag=vec4(ink,color.a*cover);
    return;
  }
  if(kind==26) {
    // Both endpoints carry the same tint until actual energy moves.
    float unit=bounds.y*.25;
    float h=props.z/unit, edge=.68*aa/unit;
    vec2 p=local/unit;
    vec2 end=vec2(abs(p.x)-h,p.y);
    float rope=length(vec2(max(0.,end.x),p.y));
    float cap=length(end);
    vec3 cable=mix(vec3(.85,.67,1.),vec3(1.,.52,.29),smoothstep(.42,.9,color.r));
    vec3 port=props.w<0. ? cable : p.x<0. ? vec3(.98,.77,.42) : vec3(.49,.91,.78);
    vec3 rim=vec3(.055,.05,.14);
    vec3 ink=mix(rim,cable,disk(rope,.77,edge));
    ink=mix(ink,rim,disk(cap,1.85,edge));
    ink=mix(ink,port,disk(cap,1.32,edge));
    float cover=max(disk(rope,1.52,edge),disk(cap,1.85,edge));
    if((p.x<0. ? color.g : color.b)>.5) {
      float star=disk(min(abs(end.x),abs(p.y)),.52,edge)*disk(cap,2.52,edge);
      ink=mix(ink,vec3(.3,.98,1.),star);
      cover=max(cover,star);
    }
    if(props.w>=0.) {
      float tip=(props.w*2.-1.)*(h-1.)+.75;
      vec2 q=vec2(p.x-tip,abs(p.y)), v=vec2(-1.5,1.3);
      float dart=length(q-v*clamp(dot(q,v)/dot(v,v),0.,1.));
      float outline=disk(dart,1.,edge);
      ink=mix(mix(ink,rim,outline),vec3(1.,.99,.94),disk(dart,.52,edge));
      cover=max(cover,outline);
    }
    frag=vec4(ink,cover*color.a);
    return;
  }
  if(kind==27) {
    float r=props.z;
    float turn=mod(atan(local.y,local.x)+.78539816,1.57079633)-.78539816;
    // Four contracting copper arcs are paid hardening, separate from
    // the local shell. Leave the worn surface visible between the arcs.
    float gain=sqrt(props.w);
    float arc=band(turn,.25+.19*gain,aa/r);
    float plate=band(d-(1.15-.10*gain)*r,max(.049*r,.40/camera.z),aa*.68);
    vec3 copper=mix(vec3(.93,.44,.19),vec3(1.,.89,.55),smoothstep(-.38,.17,turn));
    frag=vec4(copper,color.a*plate*arc*(.35+.65*gain));
    return;
  }
  if(kind==22) {
    // Two strands joined by fine fibers. The retained food is a single
    // energy pool, so the beads encode load along both halves of the web.
    float t=local.x+bounds.x-2., y=local.y, r=.54+.28*props.z;
    if(t<0. || local.x>bounds.x-2.+y*color.g) discard;
    float cloth=band(y,r,aa);
    float rail=band(abs(y)-r,.075,aa);
    vec2 uv=fract(vec2(t+y,t-y)/1.6)-.5;
    float weave=band(min(abs(uv.x),abs(uv.y))*1.6,.049,aa*.84);
    float lace=max(rail,cloth*weave*smoothstep(1.,4.,camera.w));
    vec3 edge=props.z<${DEPLOYED} ? vec3(1.,.68,.58) : vec3(.67,1.,.93);
    vec3 ink=mix(vec3(.04,.43,.48),edge,lace);
    float cover=max(.65*cloth,lace);
    if(props.w>0.) {
      float q=length(vec2(mod(t+color.r,3.2)-1.6,y));
      float bead=disk(q,max(.36+.54*props.w,.55/camera.z),aa*.68);
      ink=mix(ink,vec3(1.,.64,.08)+vec3(.0,.33,.54)*disk(q,.23,aa),bead);
      cover=max(cover,bead);
    }
    frag=vec4(ink,color.a*cover);
    return;
  }
  if(kind==23) {
    float turn=fract(atan(-local.x,local.y)/6.28318530718+1.);
    float rim=band(d-.53*props.z,max(.10*props.z,.4/camera.z),aa*.72);
    frag=vec4(.95,.74,1.,turn<props.w ? color.a*rim : 0.);
    return;
  }
  if(kind==28) {
    // Dye bound to a cell covers the corresponding fraction of its height.
    // The original tissue and its armor remain visible beneath the stain.
    float r=props.z, w=max(.038*r,.48/camera.z);
    float y=local.y-r*(1.-2.*props.w);
    float fill=smoothstep(-aa,aa,y);
    float lip=props.w<1. ? band(y,w,aa*.68) : 0.;
    float edge=band(d-r+w,w,aa*.68);
    float gloss=.17+.4*max(0.,local.y/r);
    vec3 ink=mix(color.rgb*(.55+gloss),color.rgb,edge);
    ink=mix(ink,vec3(.95,.99,1.),lip*.85);
    float cover=disk(d,r,aa)*max(lip,fill*mix(.64,.99,edge));
    frag=vec4(ink,color.a*cover);
    return;
  }
  if(kind==25) {
    vec2 p=local/props.z;
    float turn=mod(atan(p.y,p.x)+.52359878,1.04719755)-.52359878;
    float dist=length(vec2(cos(turn),sin(turn))*length(p)-vec2(.63,0.));
    float cover=disk(dist,max(.62/camera.z/props.z,.09+.11*props.w),.66*aa/props.z);
    frag=vec4(1.,.31,.73,color.a*cover*min(1.,.2+1.4*sqrt(props.w)));
    return;
  }
  if(kind==24) {
    // Wear above the socket, recoil fatigue below. A lime core is
    // toxin received through a puncture, independent of stored defense.
    vec2 p=local/props.z;
    float ar=.7*aa/props.z;
    vec3 amount=min(vec3(1.),2.*sqrt(color.rgb));
    float u=mod(p.x+.75*(p.y+.47)+.14,.28)-.14;
    float wear=band(u,.063,ar)*band(p.y+.47,.12,ar)*band(p.x,.35,ar)*amount.r;
    float zig=.29+.24*(1.-abs(abs(p.x)-.18)/.19);
    float strain=band(p.y-zig,.08,ar)*band(p.x,.41,ar)*amount.g;
    float poison=disk(length(p),.2+.23*color.b,ar)*amount.b;
    float crossMark=band(abs(p.x)-abs(p.y),.07,ar)*disk(length(p),.42,ar);
    float stop=props.w<0. ? crossMark : (props.w==0. ? band(length(p)-.24,.06,ar) : 0.);
    vec3 ink=strain>wear ? vec3(1.,.81,.39) : vec3(1.,.95,.76);
    ink=mix(ink,vec3(.75,1.,.27),poison);
    ink=mix(ink,vec3(.83,.93,1.),stop);
    frag=vec4(ink,color.a*max(max(wear,strain),max(poison,stop)));
    return;
  }
  if(kind==21) {
    // Match the moving aperture on Canvas. Keep this separate from
    // coating loss, chemistry and the bearing actually sensed last tick.
    float r=bounds.x, level=props.z;
    float width=max(.07*r,.47/camera.z);
    float seam=level==0. ? disk(length(vec2(max(abs(local.x)-.58*r,0.),local.y)),width,aa*.7) : 0.;
    float cover=level==0. ? 1. : smoothstep(r*level-.5*aa,r*level+.5*aa,abs(local.y));
    vec3 ink=mix(vec3(.031,.063,.133),vec3(1.,.87,.75),seam);
    frag=vec4(ink,color.a*disk(d,r,aa)*cover*(.85+.15*seam));
    return;
  }
  if(kind==20 || kind==33) {
    // A rounded, telescoping fang. The half-disk at the leading edge
    // has exactly the inherited tip radius, even on a bent limb.
    // Equal padding along both axes leaves the exact half-span in
    // bounds.x-bounds.y. Use the spare scalar for physical shank radius.
    float r=props.w, span=kind==33 ? 2.*(bounds.x-bounds.y) : props.z;
    vec2 p=vec2(local.x-.5*span,local.y)/r;
    float radius=length(vec2(max(0.,p.x),p.y));
    float edge=radius+.26*clamp(-p.x*r/span,0.,1.);
    if(kind==33) {
      float shank=abs(p.y)-props.z/r;
      edge=max(radius,1.+min(-p.x,shank));
    }
    float shine=sqrt(max(0.,1.-edge*edge));
    float grain=.5+.5*cos(12.*p.x);
    vec3 tissue=mix(vec3(.42,.008,.10),vec3(1.,.10,.17),shine);
    tissue+=vec3(.22,.09,.04)*grain*shine*(1.-smoothstep(-.9,-.4,p.x));
    float crown=smoothstep(-.55,.45,p.x+.12*shine);
    tissue=mix(tissue,vec3(1.,.61,.44)+color.g*vec3(0.,.32,.4),crown*shine);
    tissue+=vec3(.64,.57,.47)*exp(-8.*dot(p-vec2(.26,-.28),p-vec2(.26,-.28)));
    tissue+=vec3(.39,.18,.13)*band(p.y+.37,.06,.1)*shine;
    if(kind==33) {
      float back=band(p.x,.035,aa/r)*smoothstep(props.z/r-.04,props.z/r+.03,abs(p.y));
      tissue+=vec3(.73,.48,.34)*back;
      tissue*=1.-.34*band(p.x+.11,.065,.12);
    }
    if(color.r<0.) {
      tissue=mix(vec3(1.,.94,.8),vec3(.7,.32,1.),smoothstep(0.,.4,-1.-color.r));
      tissue*=.67+.42*shine;
      tissue+=vec3(.35,.42,.47)*crown*shine;
    }
    tissue=mix(tissue,vec3(.95,.74,1.),color.b*crown);
    if(color.r>0.) tissue=mix(tissue,vec3(.36,.17,.2),sqrt(color.r)*crown*band(edge-.76,.20,aa/r));
    frag=vec4(tissue,color.a*disk(edge,1.,aa/r));
    return;
  }
  if(kind==18) {
    // The head stays at the measured center. The tapered stroke points
    // back along the present velocity and has no effect on collisions.
    float r=props.z, span=props.w, h=local.x-.5*span;
    float u=h<0. && span*camera.z>1. ? clamp(1.+h/span,0.,1.) : 0.;
    float tail=(1.-smoothstep(.0,max(1.2*aa,.42*r),abs(local.y)))*u*.88;
    float q=length(vec2(h,local.y));
    float head=1.-smoothstep(r-.6*aa,r+.55*aa,q);
    float edge=1.-smoothstep(r+.35*aa,r+1.5*aa,q);
    vec3 light=color.rgb + .18*(1.-smoothstep(.0,r,q));
    vec3 ink=mix(color.rgb,vec3(.032,.08,.14),edge);
    frag=vec4(mix(ink,light,head),color.a*max(tail,edge));
    return;
  }
  if(kind==17 || kind==19) {
    // Tissue loss fills clockwise from twelve o'clock.
    if(kind==19 && fract(atan(local.x,-local.y)/6.28318530718 + 1.)>props.w) discard;
    // Fixed screen width and a dark lip against pale or amber skin.
    float edge=abs(d-props.z)*camera.z;
    vec3 tint=mix(color.rgb,vec3(.06,.05,.08),smoothstep(.65,1.5,edge));
    frag=vec4(tint,color.a*(1.-smoothstep(1.7,2.5,edge)));
    return;
  }
  if(kind==16) {
    float r=(d-bounds.x)*camera.z + 3.;
    vec3 tint=mix(color.rgb,vec3(.013,.036,.074),smoothstep(1.15,1.95,r));
    frag=vec4(tint,1.-smoothstep(1.95,2.95,r));
    return;
  }
  if(kind==4 || kind==9 || kind==10) {
    frag=membrane(aa);
    if(kind==10) frag.a*=layer==${ABUNDANCE_LAYER} ? .24 : .47;
  } else if(kind==6){
    vec2 st=local/(bounds.x/1.28);
    float f=length(st), rim=band(f-.97,.012,aa/bounds.x);
    vec2 p=st*3.4+props.z*1.413;
    float rock=.49*noise(p)+.31*noise(p*2.4)+.2*noise(p*5.8);
    float relief=sqrt(max(0.,1.-f*f))*.36-(st.x+st.y)*.13;
    float seam=band(fract(rock*3.5+f*.64)-.42,.018,.065);
    vec3 basalt=color.rgb*(.25+.59*rock+relief-seam*.23);
    basalt+=rim*(.09+min(1.,props.w)*.32)*vec3(.54,.94,.9);
    float solid=1.-smoothstep(.98,1.+aa/bounds.x,f);
    frag=vec4(mix(vec3(.006,.016,.034),basalt,solid),max(solid,.5*(1.-smoothstep(1.,1.27,f))));
  } else if(kind==7 || kind==8){
    float r=length(local/vec2(bounds.x,bounds.y*(kind==7?.93:.69)));
    float shell=band(r-.61,.034,aa/bounds.x);
    float core=1.-smoothstep(.14,.46,r);
    float opacity=.35*(1.-smoothstep(.34,.7,r));
    vec3 stain=color.rgb*(.58+.32*shell+.53*core);
    if(kind==8 && props.w>.5){
      // Keep the green capsule legible at distance. A dark inner rim
      // separates the coat pigment from it when the camera comes close.
      float ink=1.-smoothstep(.32,.48,r);
      float detail=smoothstep(1.4,4.2,bounds.x/aa);
      vec3 capsule=vec3(.61,1.,.68)*(.58+.32*shell+.53*core);
      stain=mix(capsule,mix(vec3(.05,.12,.19),color.rgb,ink),detail*(1.-smoothstep(.43,.54,r)));
      opacity=max(opacity,detail*ink);
    }
    frag=vec4(stain,color.a*min(1.,opacity+max(core*.71,shell*(.56+.36*props.z))));
  } else if(kind==1){
    float q=d/bounds.x;
    frag=vec4(color.rgb + .2*(1.-smoothstep(.0,.23,q)), color.a*(.84*band(q,.12,.17)+.32*exp(-3.5*q)));
  } else if(kind==2) {
    float u=.5+.5*local.x/bounds.x;
    float v=local.y-u*(sin(u*7.8-time*6.+props.z)*bounds.y*.64+.17*bounds.y);
    float width=.34*(1.-u)+.04;
    float alpha=band(v,width,aa)*.94+band(v+u*1.45,width*.34,aa)*.4;
    frag=vec4(color.rgb,(1.-u*u)*alpha*color.a);
  } else if(kind==12) {
    // Diverging jet filaments follow the measured vector in world space.
    // Narrow bright fronts move away from the orifice in simulation time.
    float u=.5+.5*local.x/bounds.x;
    float width=.21*bounds.y+u*u*.73*bounds.y;
    float radial=abs(local.y)/width;
    float plume=1.-smoothstep(.0,1.+aa/width,radial);
    float fronts=.5+.5*cos(27.*u-radial*1.8-time*10.+props.z);
    float rim=band(abs(local.y)-width*.55,.037,aa);
    float central=band(local.y,.085,aa);
    float intensity=plume*(.32+.33*fronts)+rim*(.23+.23*fronts)+central*(1.-u)*.5;
    vec3 jet=mix(color.rgb,vec3(.44,.87,1.),.72)+.17*central;
    frag=vec4(jet,color.a*intensity*(1.-smoothstep(.15,1.,u)));
  } else if(kind==13) {
    vec2 p=local/props.z;
    float tip=bounds.x/props.z-3.;
    float shaft=length(vec2(max(0.,abs(p.x)-tip),p.y));
    vec2 wing=vec2(tip-p.x,abs(p.y));
    float edge=length(wing-clamp((wing.x+wing.y)*.5,0.,5.));
    float distanceToArrow=min(shaft,edge);
    frag=vec4(mix(color.rgb,vec3(.03,.08,.15),smoothstep(.6,1.5,distanceToArrow)),
              1.-smoothstep(1.55,2.4,distanceToArrow));
  } else if(kind==15) {
    // Constant screen width with a small dot at each material endpoint.
    vec2 p=local/props.z;
    float x=abs(p.x)-(bounds.x/props.z-5.);
    float line=length(vec2(max(0.,x),p.y));
    float d=min(line,length(vec2(x,p.y))-1.7);
    frag=vec4(mix(color.rgb,vec3(.03,.08,.15),smoothstep(.65,1.45,d)),
              1.-smoothstep(1.75,2.55,d));
  } else if(kind==11) {
    // Muscle fibers thicken with measured activation. Striations follow
    // the same material coordinates as the spring changes length.
    float u=local.x/bounds.x;
    float belly=sqrt(max(0.,1.-u*u));
    float width=.15+(.18+.31*props.z)*belly;
    float alpha=1.-smoothstep(width-aa,width+aa,abs(local.y));
    float fibers=.5+.5*cos(15.708*u);
    float glint=band(local.y+width*.28,.04,aa)*.23;
    vec3 tint=mix(color.rgb,vec3(1.,.83,.58),.75*props.z);
    frag=vec4(tint+glint-.13*fibers*belly,alpha*color.a);
  } else if(kind==14) {
    vec2 p=local/props.z;
    float t=abs(p.x);
    float e=aa/props.z;
    // The tangent pad sits against the contact side of the physical cell.
    float d=max(abs(p.y+.36*t*t)-.104,t-.70);
    float grip=1.-smoothstep(-e,e,d);
    vec3 pad=color.rgb-vec3(.09,.20,.21)*smoothstep(.35,.56,t);
    frag=vec4(mix(vec3(.045,.063,.095),pad,grip),1.-smoothstep(.089,.089+e,d));
  } else if(kind==3) {
    float t=local.y/bounds.y;
    float e=aa/bounds.y;
    float u=local.x/max(.001,bounds.x);
    float swell=.50+.25*u*u;
    if(props.z>0.) swell*=1.-.94*props.z*(1.-u*u);
    float cord=1.-smoothstep(swell-.07,swell+.08+e,abs(t));
    float highlight=band(t+.48*swell,.024,e);
    if(compressSkin){
      float core=texelFetch(surfaces,ivec2(gl_FragCoord.xy),0).b;
      cord*=1.-.80*core*smoothstep(1.2,3.6,camera.z);
    }
    frag=vec4(color.rgb*(.64+.21*highlight-.17*t),cord*color.a);
  } else {
    frag=vec4(color.rgb,band(d-props.z,.12,aa)*color.a);
  }
  if(layer==7 && kind==6) frag.a*=.32;
  if(layer!=0 && layer!=4 && layer!=7) frag.a*=mix(.34,1.,smoothstep(.15,.85,camera.z));
}`;
