// One workgroup owns one body. Spread larger pools over enough rows to
// respect the device's per-axis limit, with at most one partial row.
// All lanes skip the padding together, before any per-body barriers.
export async function bodyKernel(scene,count,label,code,buffers,lanes=64) {
  const limit=scene.device.limits.maxComputeWorkgroupsPerDimension;
  const rows=Math.max(1,Math.ceil(count/limit));
  const columns=Math.ceil(count/rows);
  const run=await scene.kernel(label,code+/* wgsl */`
@compute @workgroup_size(${lanes})
fn main(@builtin(workgroup_id) group:vec3u, @builtin(num_workgroups) gridSize:vec3u,
        @builtin(local_invocation_index) lane:u32) {
  let slot=group.x+gridSize.x*group.y;
  if(slot<${count}u){updateBody(slot,lane);}
}`,buffers);
  return pass=>run(pass,columns,rows);
}
