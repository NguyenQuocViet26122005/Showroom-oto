import * as THREE from 'three';

/** Metres. The car turns at the origin, and from outside the camera looks towards -z. */
const WIDE = 15, TALL = 6.4, BACK = 9, FRONT = 14;
/** Top of the glass, and the distance between its frames. */
const HEAD = 4.7, BAY = 3;

const f = (n: number) => n.toFixed(4);
const tone = (hex: number) => { const { r, g, b } = new THREE.Color(hex); return `vec3(${f(r)}, ${f(g)}, ${f(b)})`; };

const common = `
  varying vec3 vAt;
  const vec3 HAZE = ${tone(0xf4ece4)}, MID = ${tone(0xa3b1b6)}, PLASTER = ${tone(0xe6e2dd)}, FRAME = ${tone(0x4a4543)};
  /** 1 inside a band, with an edge one pixel wide. */
  float band(float d, float wide, float pixel) { return 1.0 - smoothstep(wide - pixel * 0.5, wide + pixel * 0.5, abs(d)); }
  /** 1 below the line. */
  float under(float d) { return 1.0 - smoothstep(0.0, max(fwidth(d), 1e-5), d); }`;

/** Honed concrete: light falls in through the glass, and the frames lie in it as long soft streaks. The car stands in front of them. */
const floor = `
  uniform sampler2D uMirror; uniform vec2 uMirrorPixel; uniform vec4 uMirrorCar; uniform vec3 uMirrorAt; uniform float uMirrorOn;
  /** What the mirrored look meets of the car. The further it goes from the floor, the softer. */
  vec4 car(vec3 d) {
    float c = uMirrorCar.x, s = uMirrorCar.y, x = vAt.x - uMirrorAt.x;
    vec2 at = vec2(c * x - s * vAt.z - uMirrorAt.y, s * x + c * vAt.z), way = vec2(c * d.x - s * d.z, s * d.x + c * d.z);
    way = mix(way, vec2(1e-4), lessThan(abs(way), vec2(1e-4)));
    vec2 near = (-uMirrorCar.zw * sign(way) - at) / way;
    float far = max(0.0, max(near.x, near.y)), wide = 0.075 * far * uMirrorAt.z / (distance(vAt, cameraPosition) + far);
    float level = min(5.0, log2(max(1.0, wide)));
    vec2 uv = gl_FragCoord.xy * uMirrorPixel, reach = 0.7 * exp2(level) / vec2(textureSize(uMirror, 0));
    uv.y = 1.0 - uv.y;
    return uMirrorOn * 0.25 * (textureLod(uMirror, uv + reach * vec2(0.38, 0.92), level) + textureLod(uMirror, uv + reach * vec2(-0.92, 0.38), level)
      + textureLod(uMirror, uv + reach * vec2(-0.38, -0.92), level) + textureLod(uMirror, uv + reach * vec2(0.92, -0.38), level));
  }
  void main() {
    vec3 d = normalize(vAt - cameraPosition);
    float toBack = vAt.z + ${f(BACK)}, toFront = ${f(FRONT)} - vAt.z;
    vec3 c = ${tone(0xcbc7c2)} * (0.9 + 0.12 * exp(-toBack * 0.16) + 0.05 * exp(-toFront * 0.2));
    c *= 0.988 + 0.012 * sin(vAt.x * 1.7 + 1.9 * vAt.z) * sin(vAt.z * 1.3 - 0.8 * vAt.x);
    vec2 joint = 1.5 - abs(fract(vAt.xz / 3.0) - 0.5) * 3.0, pixel = fwidth(vAt.xz);
    vec2 line = (1.0 - smoothstep(vec2(0.0), pixel + 0.004, joint)) * (1.0 - smoothstep(vec2(0.05), vec2(0.2), pixel));
    c *= 1.0 - 0.1 * max(line.x, line.y);
    // What a mirrored look would meet on the glass wall, softer the further away it is
    float t = toBack / max(-d.z, 0.02), high = -d.y * t, across = vAt.x + d.x * t, blur = 0.05 + 0.05 * t;
    float bay = abs(fract(across / ${f(BAY)} + 0.5) - 0.5) * ${f(BAY)};
    vec3 light = mix(mix(MID, HAZE, 0.55), HAZE, smoothstep(0.4, 2.4, high));
    light = mix(FRAME, light, 0.72 + 0.28 * smoothstep(0.0, 0.035 + blur, bay));
    light = mix(light, PLASTER * 0.9, smoothstep(${f(HEAD - 0.4)} - blur, ${f(HEAD + 0.2)} + blur, high));
    if (uMirrorOn > 0.0) { vec4 seen = car(d); light = light * (1.0 - seen.a) + seen.rgb; }
    float graze = 1.0 + d.y, two = graze * graze;
    c = mix(c, light, (0.07 + 0.75 * two * two * graze) * step(0.02, -d.z));
    c *= 1.0 - 0.16 * exp((abs(vAt.x) - ${f(WIDE)}) * 1.6);
    gl_FragColor = vec4(c, 1.0);
    #include <finish>
  }`;

/** Three long lights over the car. */
const ceiling = `
  void main() {
    vec3 c = PLASTER * (0.86 + 0.1 * exp(-(vAt.z + ${f(BACK)}) * 0.2));
    float ends = 7.5 - abs(vAt.x), q = vAt.z - 2.6 * clamp(floor(vAt.z / 2.6 + 0.5), -1.0, 1.0);
    c += 0.1 * exp(-q * q * 1.2) * smoothstep(-1.0, 1.0, ends);
    c = mix(c, vec3(1.0, 0.985, 0.96), band(q, 0.11, fwidth(vAt.z)) * smoothstep(0.0, 0.02, ends));
    gl_FragColor = vec4(c, 1.0);
    #include <finish>
  }`;

/** The glass wall and the fjord beyond it: hills in the mist, still water, a terrace. */
const glass = (halfOpening: number) => `
  /** Outline of a mountain range at a compass angle. */
  float ridge(float a, float seed, float tall) {
    return tall * (0.55 + 0.3 * sin(a * 2.0 + seed) + 0.2 * (1.0 - abs(sin(a * 4.0 + seed * 2.3)))
      + 0.09 * (1.0 - abs(sin(a * 11.0 + seed * 5.1))) + 0.035 * sin(a * 29.0 + seed * 3.7) + 0.014 * sin(a * 71.0 + seed));
  }
  void main() {
    vec3 d = normalize(vAt - cameraPosition);
    float level = length(d.xz), rise = d.y / level, a = atan(d.x, -d.z);
    const vec3 FAR = ${tone(0xc6cfd3)}, NEAR = ${tone(0x72858a)};
    vec3 c = mix(HAZE, ${tone(0xd5dee4)}, smoothstep(0.02, 0.5, rise));
    c += 0.05 * smoothstep(0.5, 1.0, sin(rise * 26.0 + sin(a * 3.0) * 1.6 + a * 2.0)) * smoothstep(0.1, 0.3, rise); // thin cloud
    // Firs along the nearest shore, until they are too small to draw
    float fir = a * 300.0, size = fract(sin(floor(fir) * 12.9898) * 43758.5453), wood = 0.5 + 0.5 * sin(a * 23.0) * sin(a * 7.0 + 1.0);
    float shore = ridge(a, 8.3, 0.034) + (1.0 - 2.0 * abs(fract(fir) - 0.5)) * mix(0.0012, 0.0066, size * wood) * (1.0 - smoothstep(0.2, 0.5, fwidth(fir)));
    c = mix(c, mix(HAZE, FAR, smoothstep(-0.01, 0.1, rise)), under(rise - ridge(a, 1.7, 0.105)));
    c = mix(c, mix(mix(HAZE, FAR, 0.6), MID, smoothstep(-0.005, 0.06, rise)), under(rise - ridge(a, 4.1, 0.068)));
    c = mix(c, mix(MID, NEAR, smoothstep(0.0, 0.03, rise)), under(rise - shore));
    vec3 sea = mix(mix(MID, HAZE, 0.45), ${tone(0xb4c0c5)}, smoothstep(0.0, 0.035, -rise)) * (0.99 + 0.02 * sin(rise * 1400.0 + sin(a * 40.0) * 1.5));
    c = mix(c, sea, under(rise));
    // The paving runs on outside for a few metres. Compared as angles, which stay smooth up to the horizon
    float edge = rise + cameraPosition.y / (distance(vAt.xz, cameraPosition.xz) + 6.4);
    c = mix(c, ${tone(0xc9c4bd)} * (0.96 - 0.05 * exp(min(0.0, edge) * 60.0)), under(edge));
    c = mix(c, HAZE, 0.1); // the glass itself
    vec2 pixel = fwidth(vAt.xy);
    float bay = (fract(vAt.x / ${f(BAY)} + 0.5) - 0.5) * ${f(BAY)};
    float frame = max(band(bay, 0.035, pixel.x), max(band(vAt.y - 0.05, 0.05, pixel.y), band(vAt.y - ${f(HEAD)}, 0.06, pixel.y)));
    vec3 wall = PLASTER * (0.93 + 0.05 * smoothstep(${f(HEAD)}, ${f(TALL)}, vAt.y)) * (1.0 - 0.1 * exp((vAt.y - ${f(TALL)}) * 3.0));
    c = mix(wall, mix(c, FRAME, frame), under(vAt.y - ${f(HEAD)}) * under(abs(vAt.x) - ${f(halfOpening)}));
    gl_FragColor = vec4(c, 1.0);
    #include <finish>
  }`;

/** A closed wall that catches light from the glass at both ends. */
const side = (cover: string) => `
  void main() {
    float glow = 0.86 + 0.16 * exp(-(vAt.z + ${f(BACK)}) * 0.18) + 0.08 * exp((vAt.z - ${f(FRONT)}) * 0.2);
    vec3 c = ${cover};
    c *= glow * (1.0 - 0.12 * exp((vAt.y - ${f(TALL)}) * 2.0)) * (1.0 - 0.1 * exp(-vAt.y * 2.5));
    gl_FragColor = vec4(c, 1.0);
    #include <finish>
  }`;
/** Upright battens of ash, each its own shade. */
const battens = `
  vec3 ash() {
    float s = vAt.z / 0.3, pixel = fwidth(s), shade = fract(sin(floor(s) * 78.233) * 43758.5453);
    float batten = 1.0 - smoothstep(0.84 - pixel, 0.84 + pixel, abs(fract(s) - 0.5) * 2.0);
    return ${tone(0xcdb799)} * (0.95 + 0.07 * shade) * mix(0.9, mix(0.55, 1.0, batten), 1.0 - smoothstep(0.12, 0.4, pixel));
  }`;

// Breaks up the steps in long, even gradients
const finish = `
  gl_FragColor.rgb += (fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) - 0.5) / 300.0;
  #include <colorspace_fragment>`;

function surface(width: number, height: number, fragment: string, place: (g: THREE.PlaneGeometry) => void, uniforms: Record<string, THREE.IUniform> = {}) {
  const geometry = new THREE.PlaneGeometry(width, height);
  place(geometry);
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    depthWrite: false, toneMapped: false, uniforms,
    vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: common + fragment.replace('#include <finish>', finish),
  }));
  // After the solid parts of the car: only what they leave open is worked out
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * The showroom around the car: a glass pavilion above a misty fjord. It is one place, seen both
 * from the turntable and through the windows of the cabin, and it grows with the car on zooming.
 * Everything is worked out per pixel, so there is nothing to download and it is sharp at any zoom.
 * Every surface has a program of its own; in a shared one, each pixel would pay for all of them.
 */
export function createRoom(mirror: Record<string, THREE.IUniform>): THREE.Mesh[] {
  const middle = (FRONT - BACK) / 2, deep = FRONT + BACK;
  return [
    surface(WIDE * 2, deep, floor, (g) => g.rotateX(-Math.PI / 2).translate(0, 0, middle), mirror),
    surface(WIDE * 2, deep, ceiling, (g) => g.rotateX(Math.PI / 2).translate(0, TALL, middle)),
    surface(WIDE * 2, TALL, glass(WIDE + 1), (g) => g.translate(0, TALL / 2, -BACK)),
    surface(WIDE * 2, TALL, glass(10.5), (g) => g.rotateY(Math.PI).translate(0, TALL / 2, FRONT)),
    surface(deep, TALL, battens + side('ash()'), (g) => g.rotateY(Math.PI / 2).translate(-WIDE, TALL / 2, middle)),
    surface(deep, TALL, side('PLASTER'), (g) => g.rotateY(-Math.PI / 2).translate(WIDE, TALL / 2, middle)),
  ];
}
