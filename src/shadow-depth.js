// The soft shadow of three.js r170 (PCFSoft) reads sixteen packed texels per
// pixel and unpacks each. A depth texture with a comparison sampler lets the
// video card test four texels in one fetch, so four fetches give the same
// 4 x 4 sum: neighbouring weights (1-f, 1) and (1, f) become one linear
// lookup each, placed at their centre of mass. Bias, frustum test and
// intensity are those of three.js.
import { DepthTexture, LessEqualCompare, LinearFilter, NearestFilter, RedFormat, ShaderChunk, ShaderLib, UnsignedIntType, WebGLRenderTarget } from 'three';

// The lights of the hall in the order of the renderer: the sun, its close-up
// of the desk, the desk lamp. The names go to GLSL. The last one keeps the
// words that finishTable (finishes.js) looks for.
const MAPS = { sun: 'sunShadowDepth', desk: 'deskShadowDepth', lamp: 'spotShadowMapDepth' };

const LOOKUP = `
	float getShadow( sampler2DShadow depths, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		float shadow = 1.0;
		shadowCoord.xyz /= shadowCoord.w;
		shadowCoord.z += shadowBias;
		bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
		if ( inFrustum && shadowCoord.z <= 1.0 ) {
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			vec2 f = fract( shadowCoord.xy * shadowMapSize + 0.5 );
			vec2 uv = shadowCoord.xy - f * texelSize;
			vec2 w0 = 2.0 - f, w1 = 1.0 + f;
			vec2 p0 = uv + ( 1.0 / w0 - 1.0 ) * texelSize, p1 = uv + ( 1.0 + f / w1 ) * texelSize;
			shadow = (
				w0.x * w0.y * textureLod( depths, vec3( p0.x, p0.y, shadowCoord.z ), 0.0 ) +
				w1.x * w0.y * textureLod( depths, vec3( p1.x, p0.y, shadowCoord.z ), 0.0 ) +
				w0.x * w1.y * textureLod( depths, vec3( p0.x, p1.y, shadowCoord.z ), 0.0 ) +
				w1.x * w1.y * textureLod( depths, vec3( p1.x, p1.y, shadowCoord.z ), 0.0 )
			) * ( 1.0 / 9.0 );
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
`;

// Ask the driver itself for the smallest such target before relying on it.
function supported(gl) {
  if (typeof gl.texStorage2D !== 'function') return false;
  const { TEXTURE_2D, FRAMEBUFFER } = gl;
  const texture = gl.getParameter(gl.TEXTURE_BINDING_2D), framebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING);
  const depth = gl.createTexture(), colour = gl.createTexture(), target = gl.createFramebuffer();
  // Errors left by somebody else are not ours to judge.
  for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++);
  gl.bindFramebuffer(FRAMEBUFFER, target);
  for (const [t, format, at] of [[colour, gl.R8, gl.COLOR_ATTACHMENT0], [depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
    gl.bindTexture(TEXTURE_2D, t);
    gl.texStorage2D(TEXTURE_2D, 1, format, 4, 4);
    if (t === depth) {
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(TEXTURE_2D, filter, gl.LINEAR);
      gl.texParameteri(TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    }
    gl.framebufferTexture2D(FRAMEBUFFER, at, TEXTURE_2D, t, 0);
  }
  const good = gl.checkFramebufferStatus(FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE && gl.getError() === gl.NO_ERROR;
  gl.bindFramebuffer(FRAMEBUFFER, framebuffer);
  gl.bindTexture(TEXTURE_2D, texture);
  gl.deleteFramebuffer(target); gl.deleteTexture(depth); gl.deleteTexture(colour);
  return good;
}

// Rewrite the shader chunks. Every replacement has to land: a half-applied one
// would read a texture nobody draws, so on any surprise nothing is changed.
function patchChunks() {
  const swaps = {
    shadowmap_pars_fragment: [
      ['uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];', `$&
		uniform sampler2DShadow ${MAPS.sun}[ 1 ];
		#if NUM_DIR_LIGHT_SHADOWS == 2 && DESK_SUN
			uniform sampler2DShadow ${MAPS.desk}[ 1 ];
		#endif`],
      ['uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];', `$&
		#if SPOT_MASK & 1
			uniform sampler2DShadow ${MAPS.lamp}[ 1 ];
		#endif`],
      ['	vec2 cubeToUV( vec3 v, float texelSizeY ) {', LOOKUP + '$&'],
    ],
    lights_fragment_begin: [
      ['getShadow( directionalShadowMap[ i ]', `getShadow( ${MAPS.sun}[ 0 ]`],
      ['getShadow( directionalShadowMap[ 1 ]', `getShadow( ${MAPS.desk}[ 0 ]`],
      ['getShadow( spotShadowMap[ i ]', `getShadow( ${MAPS.lamp}[ 0 ]`],
    ],
  };
  const next = {};
  for (const [name, list] of Object.entries(swaps)) {
    next[name] = ShaderChunk[name];
    for (const [from, to] of list) {
      if (next[name].split(from).length !== 2) return false;
      next[name] = next[name].replace(from, to);
    }
  }
  Object.assign(ShaderChunk, next);
  return true;
}

// Call once, after the renderer exists and before the first program is built.
// Without support for any part of it the hall keeps the PCFSoft of three.js.
export function depthShadows(renderer, wanted = true) {
  let on = false;
  try { on = wanted && supported(renderer.getContext()) && patchChunks(); } catch (e) { console.warn(e); }
  const depths = {};
  if (on) for (const [key, name] of Object.entries(MAPS)) {
    const depth = depths[key] = new DepthTexture(1, 1, UnsignedIntType);
    depth.name = name;
    depth.minFilter = depth.magFilter = LinearFilter;
    depth.compareFunction = LessEqualCompare;
    depth.needsUpdate = true;
    // Materials copy these lists when they are built, but share the texture.
    for (const { uniforms, fragmentShader } of Object.values(ShaderLib))
      if (fragmentShader.includes('<shadowmap_pars_fragment>')) uniforms[name] = { value: [depth] };
  }
  const measure = (depth, size) => {
    depth.image.width = depth.image.height = size;
    depth.needsUpdate = true;
  };
  return {
    on,
    // Three draws into the map a shadow already has. Give it one whose depth
    // can be sampled; nothing reads its colour, a single channel is enough.
    adopt(shadow, key) {
      if (!on) return;
      const size = shadow.mapSize.x, depth = depths[key];
      shadow.map?.dispose();
      depth.dispose();
      measure(depth, size);
      shadow.map = new WebGLRenderTarget(size, size, { format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture: depth });
      shadow.map.texture.name = depth.name;
      shadow.camera.updateProjectionMatrix();
      shadow.needsUpdate = true;
    },
    // A new size keeps the same texture object: the materials hold on to it.
    resize(shadow, size) {
      const depth = shadow.map?.depthTexture;
      if (on && depth) {
        shadow.map.setSize(size, size);
        measure(depth, size);
      } else {
        shadow.map?.dispose();
        shadow.map = null;
      }
    },
  };
}
