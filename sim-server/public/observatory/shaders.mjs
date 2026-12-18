// All primitives share a single instanced quad. The long axis of a stroke
// points along a live spring or swimmer, never a pre-rendered body outline.
export const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 rect;
layout(location=1) in vec4 tint;
layout(location=2) in vec4 data;
uniform vec4 camera;
uniform vec2 screen;
out vec2 local;
out vec2 pos;
flat out vec4 color;
flat out vec4 props;
flat out vec2 bounds;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  local = corner * rect.zw;
  bounds = rect.zw;
  float a = data.y;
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
out vec4 frag;
uniform sampler2D ecology;
uniform sampler2D chemistry;
uniform sampler2D cells;
uniform vec4 camera;
uniform vec2 tank;
uniform float time;
uniform int layer;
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
float grain(vec2 p, float radius) {
  vec2 i=floor(p);
  vec2 d=fract(p)-vec2(.15+.7*hash(i),.15+.7*hash(i+39.));
  float f=hash(i+5.);
  return (1.-smoothstep(0.,radius*(.3+f), length(d)))*f;
}
vec3 water() {
  vec2 uv = pos/tank;
  vec4 field = texture(ecology, uv);
  vec4 chemicals=texture(chemistry,uv);
  vec2 p=pos*.013;
  float n=noise(p + field.a*.46);
  float fog=.55*n+.30*noise(p*2.4+n)+.15*noise(p*5.2-n);
  vec3 col=vec3(.013,.031,.071)+vec3(.012,.076,.115)*fog;
  col+=vec3(.001,.067,.070)*field.r*field.g;
  col+=vec3(.037,.019,.081)*smoothstep(.3,.78,1.-field.r);
  col+=vec3(.02,.062,.095)*field.a;
  col += mix(vec3(.01,.128,.102),vec3(.008,.004,.043),chemicals.a);
  col = mix(col,chemicals.rgb,clamp(field.b*.79,0.,.79));
  if(layer==5) col = vec3(.025,.035,.072)+chemicals.rgb*.92;
  col+=vec3(.34,.63,.68)*(grain(pos*.073+time*.013,.065)*.42+grain(pos*.207,.115)*.21);
  col+=vec3(.22,.44,.55)*grain(pos*.041+sin(time*.145)*.065,.080)*.27;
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
  if (min(edge.x,edge.y)<0.) col=vec3(.012,.020,.041);
  return col;
}
// Smooth union describes one scalloped, translucent membrane around live cells.
// The data texture contains one row per visible organism.
vec4 membrane(float aa) {
  float d=1000.;
  float q=1000.;
  vec2 nearest=vec2(0.);
  float type=0., r=1.;
  for(int i=0; i<int(props.w); i++) {
    vec4 cell=texelFetch(cells,ivec2(i,int(props.z)),0);
    vec2 v=pos-cell.xy;
    float l=length(v);
    float s=l-cell.z*1.56;
    float h=max(2.1-abs(d-s),0.);
    d=min(d,s)-h*h/8.4;
    if(l/cell.z<q){ q=l/cell.z; nearest=v/cell.z; type=cell.w; r=cell.z; }
  }
  vec3 ink=color.rgb;
  // A constant-width edge follows this animal's membrane even when
  // its neighbors have the same pigment and enter the selection area.
  if(props.x==9. && d>aa) {
    float px=d*camera.z;
    float edge=band(px-2.,.42,aa*camera.z);
    return vec4(mix(vec3(.025,.07,.1),vec3(.89,1.,.98),edge),.90*band(px-2.,1.28,aa*camera.z));
  }
  float rim=band(d,.095,aa*1.2);
  float glass=1.-smoothstep(-aa,aa,d);
  // Preserve the true membrane silhouette when the structures inside it
  // are subpixel. Bright organ highlights otherwise overwhelm the map key.
  float detail=smoothstep(.14,.65,camera.z);
  if(detail==0.) return vec4(ink,glass);
  float light=clamp(.5-(nearest.x+nearest.y)*.28,0.,1.);
  vec3 c=ink*(.22+.17*light+.17*exp(-abs(d)*1.5));
  c+=ink*(.13*band(d+.55,.045,aa*.73)+.06*noise(pos*4.));
  c=mix(c,ink*.85+vec3(.22),rim*.94);
  float ar=aa/r;
  float core=1.-smoothstep(.72-ar,.76+ar,q);
  vec3 nucleus=ink*(.38+.45*light)+.06;
  float edge=band(q-.81,.026,ar);
  float line=band(q-.55,.018,ar*.72);
  float center=1.-smoothstep(.21,.27+ar,q);
  float a=atan(nearest.y,nearest.x);
  // Functional structures remain readable when the camera follows a swimmer.
  if(type==2.) {
    float leaf=band(q-.38-.088*cos(5.*a+time*.85),.096,ar);
    nucleus=mix(ink*.29,vec3(.68,1.,.53),leaf*.91+center*.52);
  } else if(type==0.) {
    nucleus=mix(vec3(.38,.035,.08),vec3(1.,.46,.35),band(q-.45+.14*cos(3.*a),.14,ar));
  } else if(type==1.) {
    nucleus=mix(vec3(.13,.078,.068),vec3(1.,.77,.30),band(q-.46,.12,ar));
  } else if(type==5.) {
    // Paired curved fibers distinguish swimmers from jet apertures.
    float ribs=band(abs(nearest.y)-.15-.23*nearest.x*nearest.x,.065,ar);
    nucleus=mix(ink*.3,vec3(.5,1.,.83),ribs*(1.-smoothstep(.43,.62,q)));
  } else if(type==7.) {
    float nozzle=band(q-.4,.078,ar);
    nucleus=mix(vec3(.025,.09,.21),vec3(.47,.88,1.),nozzle*.92+center*.38);
  } else if(type==6.) {
    nucleus=mix(vec3(.019,.044,.062),vec3(.82,1.,1.),smoothstep(.34,.47+ar,q));
  } else if(type==3.) {
    nucleus=vec3(.40,.17,.81)+vec3(.67,.52,.91)*(center+line);
  } else {
    nucleus+=ink*line*.48+vec3(.87,.98,1.)*center*.65;
  }
  c=mix(c,nucleus,core);
  c+=vec3(.69,.9,.94)*edge*.55+vec3(.72)*band(length(nearest+vec2(.28,.31)),.09,ar*.65);
  float g=exp(-max(0.,d)*.63);
  c+=ink*.11*g+vec3(.27)*color.a*glass;
  if(layer==4) detail*=.65;
  if(layer==7) detail*=smoothstep(.38,1.8,camera.z)*.68;
  return mix(vec4(ink,glass),vec4(c,max(glass*.88+rim*.1, g*.36)),detail);
}
void main() {
  float aa=.88/camera.w;
  int kind=int(props.x);
  if(kind==0){ frag=vec4(water(),1.); return; }
  float d=length(local);
  if(kind==4 || kind==9 || kind==10) {
    frag=membrane(aa);
    if(kind==10) frag.a*=.47;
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
    float shell=band(r-.64,.07,aa/bounds.x);
    float core=1.-smoothstep(.17,.45,r);
    frag=vec4(color.rgb+core*.24,color.a*max(core,shell*(.64+.34*props.z)));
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
  } else if(kind==3) {
    float y=abs(local.y);
    float t=y/bounds.y;
    float alpha=band(t,.64,.29)*.32 + band(t-.68,.026,aa/bounds.y)*.58+band(t,.05,.19)*.36;
    frag=vec4(color.rgb,alpha*color.a);
  } else {
    frag=vec4(color.rgb,band(d-props.z,.12,aa)*color.a);
  }
  if(layer==7 && kind==6) frag.a*=.32;
  if(layer!=0 && layer!=4 && layer!=7) frag.a*=mix(.34,1.,smoothstep(.15,.85,camera.z));
}`;
