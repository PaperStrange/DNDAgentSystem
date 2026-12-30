// Software WebGL spends most of its time shading the same bank and village.
// Keep their *depth* as well as their light. Water, the cast, the ferry,
// glows and cell markers still occupy real world coordinates every frame.
// Native GPUs and SVG keep the single-pass scene.
export function terrainCache(T, renderer, scenery, scene, sun) {
  const size = new T.Vector2();
  const view = new T.Matrix4(), projection = new T.Matrix4();
  let cutaway, builds = 0, reuses = 0;
  const layer = 1;
  scenery.traverse(object => {
    if (object.isMesh && !object.material.transparent && !object.material.isMeshBasicMaterial) object.layers.set(layer);
  });
  scene.traverse(object => { if (object.isLight) object.layers.enable(layer); });
  // Moving pieces have their own contact shadows. Baking them into the bank
  // would leave a shadow behind after every step.
  sun.shadow.camera.layers.set(layer);
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1,1,T.UnsignedIntType),
    type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
    magFilter: T.NearestFilter, minFilter: T.NearestFilter,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2,2), new T.ShaderMaterial({
    uniforms: { land: {value:target.texture}, depth: {value:target.depthTexture} },
    vertexShader: `
      varying vec2 texcoord;
      void main() {
        texcoord = uv;
        gl_Position = vec4(position.xy,0.,1.);
      }`,
    fragmentShader: `
      uniform sampler2D land;
      uniform highp sampler2D depth;
      varying vec2 texcoord;
      void main() {
        gl_FragDepth = texture2D(depth,texcoord).r;
        gl_FragColor = texture2D(land,texcoord);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  quad.frustumCulled = false;
  quad.renderOrder = -100;
  scene.add(quad);
  return {
    draw(camera, visibility) {
      renderer.getDrawingBufferSize(size);
      if (builds === 0 || target.width !== size.x || target.height !== size.y || cutaway !== visibility ||
          !view.equals(camera.matrixWorldInverse) || !projection.equals(camera.projectionMatrix)) {
        cutaway = visibility;
        view.copy(camera.matrixWorldInverse);
        projection.copy(camera.projectionMatrix);
        target.setSize(size.x, size.y);
        renderer.setRenderTarget(target);
        camera.layers.set(layer);
        renderer.shadowMap.needsUpdate = true;
        try { renderer.render(scene,camera); } finally {
          camera.layers.set(0);
          renderer.setRenderTarget(null);
        }
        builds++;
      } else reuses++;
      renderer.shadowMap.needsUpdate = false;
      renderer.render(scene,camera);
    },
    diagnostics: () => ({ builds, reuses }),
    dispose() {
      quad.removeFromParent();
      quad.geometry.dispose();
      quad.material.dispose();
      target.dispose();
    },
  };
}
