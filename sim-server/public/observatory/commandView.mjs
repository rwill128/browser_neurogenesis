export const percent = (n) => (100 * n).toFixed(1) + '%';
export const bearing = (a) => ((Math.round((a * 180) / Math.PI) % 360) + 360) % 360;
export function command(label, value, angle, style, wide = false) {
  const degrees = angle == null || !value ? '' : '<em>' + bearing(angle) + '°</em>';
  return (
    '<span class="command ' +
    style +
    (wide ? '"><span style="min-width:64px">' : '"><span>') +
    label +
    '</span><i><b style="width:' +
    percent(value) +
    '"></b></i><strong>' +
    percent(value) +
    '</strong>' +
    degrees +
    '</span>'
  );
}

// Compare what the panel actually shows. Keep the more precise numbers in
// the inspection record even when the difference rounds away.
export function visibleBuildCommand(row) {
  const c = row?.commands?.find((item) => item.build === row.build);
  return c &&
    (percent(c.actual) !== percent(c.restored) ||
      (c.angle != null && (c.actual || c.restored) && bearing(c.angle) !== bearing(c.restoredAngle)))
    ? c
    : null;
}
