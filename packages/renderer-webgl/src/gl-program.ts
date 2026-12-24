export interface GlProgram {
  readonly program: WebGLProgram
  readonly uniforms: Record<string, WebGLUniformLocation | null>
  readonly attributes: Record<string, number>
}

export function linkProgram(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
  uniforms: readonly string[],
  attributes: readonly string[]
): GlProgram {
  const program = required(gl.createProgram(), 'program')
  const shaders = [
    compile(gl, gl.VERTEX_SHADER, vertexSource),
    compile(gl, gl.FRAGMENT_SHADER, fragmentSource)
  ]
  for (const shader of shaders) gl.attachShader(program, shader)
  gl.linkProgram(program)
  for (const shader of shaders) gl.deleteShader(shader)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(
      `WebGL program failed to link: ${gl.getProgramInfoLog(program) ?? ''}`
    )
  return {
    program,
    uniforms: Object.fromEntries(
      uniforms.map((name) => [name, gl.getUniformLocation(program, name)])
    ),
    attributes: Object.fromEntries(
      attributes.map((name) => [name, gl.getAttribLocation(program, name)])
    )
  }
}

function compile(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader {
  const shader = required(gl.createShader(type), 'shader')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? ''
    gl.deleteShader(shader)
    throw new Error(`WebGL shader failed to compile: ${log}`)
  }
  return shader
}

export function required<T>(value: T | null, what: string): T {
  if (value === null) throw new Error(`WebGL could not create a ${what}.`)
  return value
}
