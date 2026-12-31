import * as THREE from 'three';

/** GLTFLoader may also name a spoke mesh "wheel_1". Only the four root
 * nodes are wheel assemblies. Set up pivots in car space before it moves. */
export function mountWheels(body: THREE.Object3D, car: THREE.Group, caliper: THREE.Material) {
  const axles = body.children.filter((node) => /^wheel_[0-3]$/.test(node.name));
  if (axles.length !== 4) throw new Error('Expected four wheel assemblies');
  const hubs = axles.map((wheel) => {
    const hub = new THREE.Group();
    const bounds = new THREE.Box3().setFromObject(wheel);
    bounds.getCenter(hub.position);
    car.add(hub);
    hub.attach(wheel);
    // The brake caliper stays on the suspension while the rotor spins.
    const brake = wheel.children.find((part) => part instanceof THREE.Mesh && part.material === caliper);
    if (brake) car.attach(brake);
    return { hub, brake, radius: (bounds.max.y - bounds.min.y) / 2 };
  });
  return {
    roll(x: number) {
      for (const { hub, radius } of hubs) hub.rotation.z = -x / radius;
    },
    show(visible: boolean) {
      for (const { hub, brake } of hubs) {
        hub.visible = visible;
        if (brake) brake.visible = visible;
      }
    },
  };
}
