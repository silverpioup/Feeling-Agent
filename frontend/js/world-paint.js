// The panoramic sky and the pigment atlases are authored in display sRGB.
// Decode the reverse RRT/ODT fit just once per sample in linear light. This
// leaves room above paper white for glints, caustics and practical lamps.
// Input must already be a hardware-decoded sRGB sample.
export const pigment = `
vec3 pigment(vec3 linearRGB) {
  const mat3 toDisplayAcademy = mat3(.64304,.05927,.00596,.31119,.93144,.06393,.04578,.00929,.93012);
  const mat3 fromSceneAcademy = mat3(1.76474,-.14703,-.03634,-.67578,1.16025,-.16244,-.08896,-.01322,1.19877);
  vec3 t = toDisplayAcademy*clamp(linearRGB,0.,.982);
  vec3 a=1.-.983729*t, b=.0245786-.432951*t;
  vec3 x=(sqrt(b*b+4.*a*(.000090537+.238081*t))-b)/max(2.*a,.07);
  return max(vec3(.0007),fromSceneAcademy*x*.566);
}
`;

