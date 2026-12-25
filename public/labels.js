// Étiquettes HTML posées sur la scène. Comme le CSS2DRenderer de three, mais on n'écrit dans la page que
// ce qui a changé : une vue immobile ne redemande aucune mise en page au navigateur.
import * as THREE from "three";

export function createLabels() {
  const domElement = document.createElement("div"), view = new THREE.Matrix4(), v = new THREE.Vector3(), eye = new THREE.Vector3();
  domElement.style.overflow = "hidden";
  let w = 0, h = 0, shown = new Set(), before = new Set();
  const show = (o, on) => {
    if (o._shown !== on) (o._shown = on), (o.element.style.display = on ? "" : "none");
  };
  return {
    domElement,
    setSize(a, b) {
      w = a / 2, h = b / 2;
      Object.assign(domElement.style, { width: `${a}px`, height: `${b}px` });
    },
    /** list = étiquettes visibles, positions à jour (voir world.js). */
    render(list, camera) {
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      eye.setFromMatrixPosition(camera.matrixWorld);
      [shown, before] = [before, shown];
      shown.clear();
      const order = [];
      for (const o of list) {
        v.setFromMatrixPosition(o.matrixWorld);
        o._far = v.distanceToSquared(eye);
        v.applyMatrix4(view);
        shown.add(o), before.delete(o);
        const on = v.z >= -1 && v.z <= 1;
        show(o, on);
        if (!on) continue;
        order.push(o);
        // Au dixième de point près : en deçà, le mouvement ne se voit pas.
        const x = Math.round((v.x * w + w) * 10) / 10, y = Math.round((h - v.y * h) * 10) / 10;
        if (o._x !== x || o._y !== y) (o._x = x), (o._y = y), (o.element.style.transform = `translate(${-100 * o.center.x}%,${-100 * o.center.y}%)translate(${x}px,${y}px)`);
        if (o.element.parentNode !== domElement) domElement.appendChild(o.element);
      }
      for (const o of before) show(o, false);
      order.sort((a, b) => a._far - b._far);
      for (let i = 0; i < order.length; i++) if (order[i]._rank !== order.length - i) order[i].element.style.zIndex = order[i]._rank = order.length - i;
    },
  };
}
