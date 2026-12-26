// Images de reflets (ciel, pièce) : une fois faites, on rend à la carte graphique ce qui n'a servi qu'à
// les fabriquer, une image de travail et une profondeur, soit une fois et demie le poids de l'image elle-même.

/** made = image de reflets que pmrem vient de rendre. La renvoie, sans ses restes. */
export function tidy(renderer, pmrem, made) {
  pmrem._pingPongRenderTarget?.dispose(); // recréée d'elle-même au prochain ciel
  const kept = renderer.properties.get(made), depth = kept.__webglDepthbuffer, gl = renderer.getContext();
  if (!depth || !kept.__webglFramebuffer || Array.isArray(depth)) return made;
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER, kept.__webglFramebuffer);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null);
  gl.deleteRenderbuffer(depth), delete kept.__webglDepthbuffer;
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER, null);
  made.depthBuffer = false;
  return made;
}
