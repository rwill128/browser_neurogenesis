// Resolve the normal component of water-relative velocity at the midpoint
// of a physical link. A load at the midpoint splits evenly, including the
// torque about the center of mass. A dry or edge-on rod generates no wake.
// This applies to limbs, braces and unpatterned tissue alike.
export function applyLinkDrag(body,field,settings,coupling,indexed=false) {
  const direct=field.Vx && field.Vy && typeof field.IX==='function';
  if (!(coupling>0) || (!direct && !field.getVelocityAtWorld)) return;
  const {sx,sy,dt}=settings;
  if (!(dt>0)) return;
  const response=1-Math.exp(-dt*42*Math.sqrt(coupling));
  for (const link of body.springs) {
    const {p1:a,p2:b,girth}=link;
    if (girth===undefined || link.detached || a.detached || b.detached) continue;
    const dx=b.pos.x-a.pos.x,dy=b.pos.y-a.pos.y;
    const len2=dx*dx+dy*dy;
    if (!(len2>1e-8)) continue;
    const x=Math.floor((a.pos.x+b.pos.x)*.5/sx), y=Math.floor((a.pos.y+b.pos.y)*.5/sy);
    const i=direct ? field.IX(x,y) : -1;
    const wet=field.land ? 1-field.land[i] : 1;
    if (!(wet>0)) continue;
    let u,v;
    if (i>=0 && i<field.Vx.length) {
      u=field.Vx[i]; v=field.Vy[i];
    } else {
      const sample=field.getVelocityAtWorld?.((a.pos.x+b.pos.x)*.5,(a.pos.y+b.pos.y)*.5);
      u=sample?.vx; v=sample?.vy;
    }
    const vx=(a.pos.x-a.prevPos.x+b.pos.x-b.prevPos.x)*(.5/dt)-(Number.isFinite(u)?u*sx:0);
    const vy=(a.pos.y-a.prevPos.y+b.pos.y-b.prevPos.y)*(.5/dt)-(Number.isFinite(v)?v*sy:0);
    const cross=dx*vy-dy*vx;
    if (!cross || !Number.isFinite(cross)) continue;
    // Limit the combined impulse on each endpoint even on a densely
    // braced hub. Count the projected span including both attachments.
    const width=a.radius+b.radius;
    const exposure=Math.min(1,Math.sqrt(len2)/width);
    const mass=Math.min(a.mass/a.linkCount,b.mass/b.linkCount);
    const share=response*wet*mass*exposure*(.4+.6*girth);
    const scale=share*cross/len2;
    const ix=dy*scale,iy=-dx*scale;
    if (Math.abs(ix)+Math.abs(iy)<1e-8) continue;
    a.force.x+=ix/dt;
    a.force.y+=iy/dt;
    b.force.x+=ix/dt;
    b.force.y+=iy/dt;
    // As for the cell drag pass, water stores grid velocities rather
    // than particle momenta. Cap both components before deposition.
    const wx=-2*ix/sx,wy=-2*iy/sy;
    const factor=settings.cap/Math.max(settings.cap,Math.abs(wx),Math.abs(wy));
    if (field.addVelocity && Math.abs(wx)+Math.abs(wy)>=settings.epsilon) {
      if (indexed) field.addVelocity(x,y,wx*factor,wy*factor,i);
      else field.addVelocity(x,y,wx*factor,wy*factor);
    }
  }
}
