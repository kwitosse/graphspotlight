/** Full-screen triangle; one fragment per node texel. */
export const QUAD_VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

/**
 * One d3-force tick per node (Jacobi form): link, exact many-body, x/y
 * centering and collision from the previous state, then velocity decay and
 * integration. State texel: (x, y, vx, vy).
 */
export const TICK_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp isampler2D;
uniform sampler2D uState;
uniform isampler2D uOffsets;
uniform sampler2D uNeighbors;
uniform int uCount;
uniform int uWidth;
uniform int uNeighborWidth;
uniform float uAlpha;
uniform float uCharge;
uniform float uLinkDistance;
uniform vec2 uCenter;
uniform float uCenterStrength;
uniform float uCollisionRadius;
uniform float uVelocityDecay;
out vec4 outState;

ivec2 cell(int index, int width) { return ivec2(index % width, index / width); }

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  int i = here.y * uWidth + here.x;
  vec4 self = texelFetch(uState, here, 0);
  if (i >= uCount) { outState = self; return; }
  vec2 position = self.xy;
  vec2 velocity = self.zw;
  vec2 delta = vec2(0.0);

  // forceLink: strength and degree bias are pre-folded per adjacency entry.
  ivec2 range = texelFetch(uOffsets, here, 0).xy;
  for (int k = 0; k < range.y; k++) {
    vec4 entry = texelFetch(uNeighbors, cell(range.x + k, uNeighborWidth), 0);
    vec4 other = texelFetch(uState, cell(int(entry.x + 0.5), uWidth), 0);
    vec2 d = (other.xy + other.zw) - (position + velocity);
    float l = length(d);
    if (l > 0.0) delta += d * ((l - uLinkDistance) / l * uAlpha * entry.y);
  }

  // forceManyBody (exact, distanceMin = 1) and forceCollide (strength 0.7).
  float radius2 = 4.0 * uCollisionRadius * uCollisionRadius;
  vec2 predicted = position + velocity;
  for (int j = 0; j < uCount; j++) {
    if (j == i) continue;
    vec4 other = texelFetch(uState, cell(j, uWidth), 0);
    vec2 d = other.xy - position;
    float l2 = dot(d, d);
    if (l2 > 0.0) {
      float l = l2 < 1.0 ? sqrt(l2) : l2;
      delta += d * (uCharge * uAlpha / l);
    }
    if (radius2 > 0.0) {
      vec2 c = predicted - (other.xy + other.zw);
      float c2 = dot(c, c);
      if (c2 < radius2 && c2 > 0.0) {
        float cl = sqrt(c2);
        delta += c * ((2.0 * uCollisionRadius - cl) / cl * 0.7 * 0.5);
      }
    }
  }

  // forceX / forceY
  delta += (uCenter - position) * (uCenterStrength * uAlpha);

  velocity = (velocity + delta) * uVelocityDecay;
  outState = vec4(position + velocity, velocity);
}`
