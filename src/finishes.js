import { ShaderChunk } from 'three';

const fineMetal = mat => mat.name === 'Reglas' || mat.name === 'Tuercas';

// The exposed faces of the railing are 12–15 mm wide. On a grazing
// face one pixel can cover the whole width, even at arm's length.
// Compress only the specular peak there, leaving diffuse light alone.
export function finishRailing(mat) {
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition);
      float footprint = max(dot(dx, dx), dot(dy, dy));
      float thin = smoothstep(.006 * .006, .018 * .018, footprint);
      float glint = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
      outgoingLight = totalDiffuse + totalEmissiveRadiance
        + totalSpecular / (1. + thin * 10. * max(0., glint - .035));
      #include <opaque_fragment>`);
  };
}

// Average the relief and polish over a slightly wider footprint, keeping the
// colour map at full detail. A shortened mip normal indicates unresolved
// slopes. Measure it before normalScale and normalization, so small camera
// moves don't switch the estimate between neighbouring 2x2 pixel groups.
export function filterHighlights(mat, surface = 'wood') {
  if (!mat.normalMap) return;
  const guide = fineMetal(mat);
  const original = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => key + '|gloss-' + surface + (guide ? '-guide' : '');
  mat.onBeforeCompile = function(sh, renderer) {
    original.call(this, sh, renderer);
    // The leather desktop already has a separate grain filter.
    const amount = surface === 'desk' ? '1. - smoothstep(.90, .965, vTable.y)' : '1.';
    // The thin sides of drawer mouldings reflect a concentrated strip
    // of lamp light. Broaden it at grazing angles, away from the leather.
    const width = surface === 'desk'
      ? '.0081 + .043 * (1. - smoothstep(.4, .78, abs(dot(nonPerturbedNormal, normalize(vViewPosition)))))'
      : surface === 'metal' ? '.0046' : '.0081';
    // finishWalnut adds the burnish of the flutes at this include later.
    const polish = surface === 'pilaster' ? '#include <roughnessmap_fragment>' :
      ShaderChunk.roughnessmap_fragment.replace('vRoughnessMapUv )', 'vRoughnessMapUv, .55 * glossFilter )');
    const relief = ShaderChunk.normal_fragment_maps
      .replaceAll('vNormalMapUv )', 'vNormalMapUv, .75 * glossFilter )')
      .replace('mapN.xy *= normalScale;', `
        // The 8-bit neutral normal can already be about .016 short in
        // squared length. Ignore this quantization floor.
        float slopeSpread = max(0., .978 - dot(mapN, mapN));
        float ggxWidth = roughnessFactor * roughnessFactor;
        float filteredWidth = ggxWidth * ggxWidth + ${width} + min(.05, .28 * slopeSpread);
        roughnessFactor = mix(roughnessFactor, min(1., sqrt(sqrt(filteredWidth))), glossFilter);
        mapN.xy *= normalScale;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', `float glossFilter = ${amount};\n${polish}`)
      .replace('#include <normal_fragment_maps>', relief);
    if (surface === 'pilaster') {
      // The colour encodes the stain across a flute. At a silhouette the
      // pixel centre may lie outside its narrow face, extrapolating the
      // stain to negative values. Sample it inside the covered triangle.
      for (const stage of ['vertex', 'fragment']) {
        const chunk = 'color_pars_' + stage;
        sh[stage + 'Shader'] = sh[stage + 'Shader'].replace('#include <' + chunk + '>',
          ShaderChunk[chunk].replaceAll('varying ', 'centroid varying '));
      }
    }
    if (guide) {
      // These meshes are triangle lists. The fastest change of a barycentric
      // coordinate measures the inverse of the projected triangle's shortest
      // altitude. Roll off the brightest glints as facets approach pixel size.
      const varying = 'varying vec2 vCorner;\n';
      sh.vertexShader = varying + sh.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        int corner = gl_VertexID % 3;
        vCorner = vec2(corner == 0, corner == 1);`);
      sh.fragmentShader = varying + sh.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 footprint = fwidth(vec3(vCorner, 1. - vCorner.x - vCorner.y));
        float sliver = smoothstep(.12, 1.32, max(max(footprint.x, footprint.y), footprint.z));
        float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        float excess = max(0., peak - .045);
        outgoingLight /= 1. + 8. * excess * sliver;
        #include <opaque_fragment>`);
    }
  };
  mat.needsUpdate = true;
}

// The room's environment probe predates the roof light. Add its reflection
// only to polished desk surfaces. Width follows roughness and viewing angle.
const roofReflection = `
  uniform float skyExposure;
  vec3 skylight(vec3 n,vec3 v,float blur) {
    vec3 r=(vec4(reflect(-v,n),0.)*viewMatrix).xyz;
    vec2 p=r.xz/max(.05,r.y);
    float edge=1.-smoothstep(.41-blur,.41+blur,abs(p.x));
    edge*=1.-smoothstep(1.1-blur,1.1+blur,abs(p.y+.69));
    // Suppress subpixel reflection bars on rounded surfaces.
    vec2 pitch=p*vec2(9.8,3.5);
    vec2 coverage=smoothstep(vec2(.06),vec2(.48),fwidth(pitch));
    vec2 panes=mix(smoothstep(vec2(0.),vec2(.16),abs(fract(pitch+.5)-.5)),vec2(.86),coverage);
    float window=edge*smoothstep(.13,.37,r.y)*(.74+.26*panes.x*panes.y);
    // Soft, narrower reflection of the high panes behind the writer.
    vec2 back=r.xy/max(.05,r.z);
    float band=smoothstep(.43-blur,.43+blur,back.y)*(1.-smoothstep(.77-blur,.77+blur,back.y));
    float pane=.78+.22*smoothstep(.018,.096+blur,abs(fract(back.x*5.+.5)-.5));
    window+=.38*band*pane*smoothstep(.35,.74,r.z);
    float rim=pow(1.-clamp(dot(n,v),0.,1.),3.);
    return vec3(.91,.88,.78)*(window*(.39+rim)*skyExposure+rim*.13);
  }
`;

// Outer green casing and inner milk glass share a single mesh. Classify
// them by the direction of the surface in the original shade coordinates.
function opaline(sh) {
  const vary = 'varying vec3 vShade; varying float vOutside;\n';
  sh.vertexShader = vary+sh.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vShade=position;
    vec3 axis=vec3(clamp(position.x,-.44,.44),.71,.29);
    vOutside=smoothstep(-.05,.08,dot(position-axis,normal));`);
  sh.fragmentShader = vary+'uniform float uOn;\n'+roofReflection+sh.fragmentShader
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      float height=vShade.y-.44-.27*(vShade.z-.08);
      float rolled=1.-smoothstep(.002,.012,height);
      float jade=vOutside*(1.-rolled);
      // Thickness varies across the rolled lip and the two rounded ends.
      float end=smoothstep(.49,.79,abs(vShade.x));
      float variation=.965+.29*diffuseColor.g;
      diffuseColor.rgb=mix(vec3(.41,.362,.246),vec3(.003,.024,.009)*variation,jade);`)
    .replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      // Light diffused through the milk liner, with deeper green glass at
      // the crown and wider falloff at the socket end of the bulb.
      float d=length(vec2(max(0.,abs(vShade.x-.075)-.155),1.48*(height-.135)));
      float pool=1./(1.+12.*d*d);
      float edge=1.-smoothstep(.01,.083,height);
      vec3 lit=mix(vec3(.001,.005,.002),vec3(.018,.118,.032),pool);
      lit*=mix(1.18,.26,smoothstep(.055,.4,height))*(1.-.57*end);
      lit+=vec3(.038,.068,.009)*edge*(.3+pool);
      totalEmissiveRadiance+=mix(vec3(1.22,.68,.285)*(.58+.6*pool),lit*variation,jade)*uOn;`)
    .replace('#include <opaque_fragment>',`
      vec3 glassN=normalize(mix(normal,nonPerturbedNormal,.54));
      vec3 viewDir=normalize(vViewPosition);
      float grazing=1.-clamp(dot(viewDir,glassN),0.,1.);
      outgoingLight+=skylight(glassN,viewDir,.16)*(.16+.3*grazing)*envMapIntensity;
      // The high windows behind the chair appear as soft broken arcs
      // across the curved glass, following the viewer as the lamp moves.
      vec3 reflected=(vec4(reflect(-viewDir,glassN),0.)*viewMatrix).xyz;
      vec2 q=reflected.xy/max(.24,reflected.z);
      float bay=abs(fract(q.x*2.22+.5)-.5);
      float arch=length(vec2(bay,max(0.,q.y-.52)*2.22));
      float pane=(1.-smoothstep(.33,.51,arch))*smoothstep(.28,.41,q.y);
      pane*=1.-smoothstep(1.12,1.39,abs(q.x));
      outgoingLight+=vec3(.037,.041,.039)*pane*skyExposure*smoothstep(.35,.61,reflected.z)*jade;
      outgoingLight+=vec3(.016,.024,.021)*grazing*grazing;
      #include <opaque_fragment>`);
}

function metal(sh) {
  sh.fragmentShader = roofReflection+sh.fragmentShader
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor*.85+.065,.18,.66);`)
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      // Keep the scanned finish and the black enamel's cool undertone.
      diffuseColor.rgb=diffuseColor.rgb*1.24+vec3(.013,.016,.02);`)
    .replace('#include <opaque_fragment>',`
      // Compress the hot reflection of the lamp on the platen and ribbon guides.
      float hot=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
      outgoingLight*=.45+.55/(1.+hot*.89);
      outgoingLight+=skylight(normal,normalize(vViewPosition),roughnessFactor*.67)
        *mix(vec3(.04),vec3(.115),metalnessFactor)*envMapIntensity;
      #include <opaque_fragment>`);
}

// The shade overhangs its foot. Measure the base in lamp coordinates
// and carry it through the same transform as the moving lamp.
export function finishTable(desk,lamp,grain,anisotropy,camera,weight,slab) {
  const seen = new Set();
  desk.traverse(o=>{
    const m=o.material;
    if(!o.isMesh || m.name!=='Desk' || seen.has(m))return;
    seen.add(m);
    for(const tex of [m.map,m.normalMap,m.roughnessMap])if(tex){
      tex.anisotropy=Math.min(8,anisotropy);
      tex.needsUpdate=true;
    }
    // The desk lamp is the only shadow-casting spot. Reuse its visibility
    // for the fill light that would otherwise wash out small silhouettes.
    const lights = ShaderChunk.lights_fragment_begin.replace(
      /directLight\.color \*= (.*spotShadowMap.*);/,
      'lampVisibility = $1; directLight.color *= lampVisibility;');
    m.customProgramCacheKey=()=>'desk-hide';
    m.onBeforeCompile=sh=>{
      sh.uniforms.lampPresent={get value(){return camera.layers.test(lamp.group.layers);}};
      sh.uniforms.weightFrame={value:weight.group.matrixWorld};
      sh.uniforms.weightPresent={get value(){return weight.group.visible && camera.layers.test(weight.group.layers);}};
      sh.uniforms.footTransform={value:lamp.group.matrixWorld};
      sh.uniforms.hideGrain={value:grain};
      sh.uniforms.bulbCenter={value:lamp.light.position};
      sh.uniforms.chainMatrix={value:lamp.chain.matrixWorld};
      sh.uniforms.dropLength=lamp.drop;
      sh.uniforms.lampPower=lamp.uOn;
      sh.vertexShader='uniform mat4 weightFrame; varying vec3 vSlab; uniform mat4 footTransform,chainMatrix; uniform vec3 bulbCenter; uniform float dropLength; varying vec3 vTable,vFoot; varying vec2 vDrop;\n'+sh.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vTable=(modelMatrix*vec4(transformed,1.)).xyz;
        vSlab=transpose(mat3(weightFrame))*(vTable-weightFrame[3].xyz);
        vFoot=(footTransform*vec4(-.00032,0.,-.03454,1.)).xyz;
        // Project the pull onto the desktop from the centre of the bulb.
        vec3 bulb=(footTransform*vec4(bulbCenter,1.)).xyz;
        vec3 tip=(chainMatrix*vec4(0.,-dropLength+.009,0.,1.)).xyz;
        vec2 axis=normalize(footTransform[0].xz);
        vec2 hit=bulb.xz+(tip.xz-bulb.xz)*(bulb.y-vFoot.y)/max(.06,bulb.y-tip.y);
        vec2 delta=vTable.xz-hit;
        vDrop=vec2(dot(delta,axis),dot(delta,vec2(-axis.y,axis.x)));`);
      sh.fragmentShader='uniform bool weightPresent; varying vec3 vSlab; uniform bool lampPresent; uniform float lampPower; varying vec2 vDrop; uniform sampler2D hideGrain; varying vec3 vTable,vFoot;\n'+sh.fragmentShader
        .replace('#include <lights_fragment_begin>', 'float lampVisibility=1.;\n'+lights)
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          // Soften the large, baked bumps and recover fine calfskin grain.
          float top=smoothstep(.90,.965,vTable.y)*smoothstep(.87,.98,(vec4(nonPerturbedNormal,0.)*viewMatrix).y);
          // Average the finest pores over a slightly larger footprint.
          // Sharp specular peaks otherwise sparkle as the desk moves
          // across the pixel grid during a turn.
          vec2 pores=texture2D(hideGrain,vTable.xz*6.4,.55).rg*2.-1.;
          vec3 small=mat3(viewMatrix)*vec3(pores.x,0.,pores.y);
          normal=normalize(mix(normal,nonPerturbedNormal,.24*top)+small*.29*top);
          roughnessFactor=mix(roughnessFactor,.53+.045*pores.x,top*.44);`)
        .replace('#include <opaque_fragment>', `
          float edge=length(vTable.xz-vFoot.xz)-.101;
          float occlusion=.62*(1.-smoothstep(-.006,.009,edge))+.33*(1.-smoothstep(-.016,.046,edge));
          // Contact with the malachite foot, even in the shade of a mullion.
          // As it lifts, the real cast shadows take over.
          if(weightPresent && top>0. && abs(vSlab.y)<.056){
            float lift=max(0.,-vSlab.y);
            vec2 q=abs(vSlab.xz)-vec2(${slab.w/2},${slab.d/2})+.004;
            float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.004;
            float ao=1.-smoothstep(-.005-lift*.36,.015+lift*.6,d);
            outgoingLight*=1.-top*ao*.71*(1.-smoothstep(.0,.055,lift));
          }
          if(lampPresent && top>0.){
            float fill=1.-smoothstep(.45,1.12,edge);
            outgoingLight*=1.-.39*fill*top*lampPower*(1.-lampVisibility);
            // The small pull intercepts only a fraction of the broad liner.
            vec2 penumbra=vDrop/vec2(.049,.027);
            float soft=.108*lampPower*exp(-dot(penumbra,penumbra));
            outgoingLight*=1.-(occlusion+soft)*top*(1.-smoothstep(.001,.036,abs(vTable.y-vFoot.y)));
          }
          #include <opaque_fragment>`);
    };
    filterHighlights(m, 'desk');
  });
}

// Old brass has a satin finish in the recesses and a paler burnish
// where the raised edges have been handled.
function brass(sh) {
  sh.fragmentShader=roofReflection+sh.fragmentShader
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      float wear=smoothstep(.07,.44,diffuseColor.r);
      diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.74,.81,.85),
        diffuseColor.rgb*vec3(1.04,1.1,1.2),wear)+vec3(.011,.007,.003);`)
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.67*roughnessFactor+.19-.072*wear,.28,.56);`)
    .replace('#include <opaque_fragment>',`
      outgoingLight+=skylight(normal,normalize(vViewPosition),roughnessFactor*.75)
        *vec3(.146,.119,.082)*envMapIntensity;
      #include <opaque_fragment>`);
}

const hardware = new Set(['Base_maquina','Rodillo','Tuercas','Reglas']);
export function finishDesk(environment,lamp,tw) {
  const finishes = new Map(), skyExposure={value:1};
  const polish=(mat,k,patch)=>{
    if(finishes.has(mat))return;
    // With an implicit envMap Three uses the scene intensity for all materials.
    // Share the same probe explicitly to control the balance on small objects.
    mat.envMap=environment;
    const original=mat.onBeforeCompile;
    const key=mat.customProgramCacheKey();
    mat.onBeforeCompile=function(sh,renderer){
      original.call(this,sh,renderer);
      sh.uniforms.skyExposure=skyExposure;
      if(patch===opaline)sh.uniforms.uOn=lamp.uOn;
      patch(sh);
    };
    mat.customProgramCacheKey=()=>key+patch.name;
    mat.needsUpdate=true;
    finishes.set(mat,k);
  };
  for(const o of lamp.glass){
    const m=o.material;
    m.color.set(0xffffff);
    m.metalness=0; m.roughness=.19;
    m.normalScale.multiplyScalar(.32);
    m.roughnessMap=m.metalnessMap=m.aoMap=null;
    polish(m,.97,opaline);
  }
  lamp.group.traverse(o=>{
    if(!o.isMesh || !o.material.isMeshStandardMaterial || lamp.glass.includes(o))return;
    if(o.name==='defaultMaterial_35'){
      // The little opal bulb shares a texture atlas with the brass socket.
      const bulb=o.material=o.material.clone();
      bulb.emissive.set(0xffdc99);
      bulb.onBeforeCompile=sh=>{
        sh.uniforms.uOn=lamp.uOn;
        sh.fragmentShader='uniform float uOn;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n totalEmissiveRadiance *= 2.8*uOn;');
      };
    }else polish(o.material,1.14,brass);
  });
  const filtered = new Set();
  tw?.group.traverse(o=>{
    const m=o.material;
    if (!o.isMesh) return;
    // gl_VertexID identifies the three corners only in a triangle list.
    if (o.geometry.index && m.normalMap && fineMetal(m)) {
      o.geometry = o.geometry.toNonIndexed();
    }
    if(filtered.has(m) || !(hardware.has(m.name) || m.name==='Teclas'))return;
    filtered.add(m);
    if(hardware.has(m.name))polish(m,m.name==='Base_maquina'?1.93:1.57,metal);
    filterHighlights(m, 'metal');
  });
  return (intensity,day)=>{
    skyExposure.value=.085+.915*day;
    for(const [mat,k] of finishes)mat.envMapIntensity=k*intensity;
  };
}
