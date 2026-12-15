import * as THREE from 'three';

export interface PlayerAircraftRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  propeller: THREE.Group;
  propBlurDisc: THREE.Mesh;
  leftAileron: THREE.Group;
  rightAileron: THREE.Group;
  elevator: THREE.Group;
  rudder: THREE.Group;
  boostFlame: THREE.Mesh;
  hitFlashMaterials: THREE.MeshStandardMaterial[];
  gunMuzzles: [THREE.Vector3, THREE.Vector3];
}

/**
 * Builds the polished, original composite low-poly Sporty Training Aircraft.
 * Forward axis is -Z, Up is +Y, Right is +X.
 */
export function createPlayerAircraftModel(): PlayerAircraftRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const whiteFuselageMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7fb,
    roughness: 0.34,
    metalness: 0.12,
  });
  const orangeWingMat = new THREE.MeshStandardMaterial({
    color: 0xff6b2b,
    roughness: 0.32,
    metalness: 0.14,
  });
  const navyCanopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x132642,
    roughness: 0.1,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const darkMechMat = new THREE.MeshStandardMaterial({
    color: 0x333b47,
    roughness: 0.55,
    metalness: 0.65,
  });
  const trimStripeMat = new THREE.MeshStandardMaterial({
    color: 0x192b47,
    roughness: 0.38,
    metalness: 0.18,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1e2228,
    roughness: 0.9,
    metalness: 0.05,
  });
  const wingtipLeftMat = new THREE.MeshStandardMaterial({
    color: 0xff3b3b,
    emissive: 0xff2222,
    emissiveIntensity: 0.5,
    roughness: 0.3,
  });
  const wingtipRightMat = new THREE.MeshStandardMaterial({
    color: 0x38ff90,
    emissive: 0x20dd70,
    emissiveIntensity: 0.5,
    roughness: 0.3,
  });

  // 1. Sculpted Aerodynamic Fuselage using LatheGeometry along Z
  const fuselageProfile = [
    new THREE.Vector2(0.01, -4.6),  // Nose tip
    new THREE.Vector2(0.55, -4.2),  // Engine cowling front
    new THREE.Vector2(0.76, -3.2),  // Cowling rear
    new THREE.Vector2(0.84, -1.4),  // Cockpit midsection
    new THREE.Vector2(0.78, 0.5),   // Aft cockpit
    new THREE.Vector2(0.52, 2.5),   // Tail boom mid
    new THREE.Vector2(0.24, 4.4),   // Tail cone
    new THREE.Vector2(0.06, 4.9),   // Tail end
  ];
  const fuselageGeo = new THREE.LatheGeometry(fuselageProfile, 12);
  fuselageGeo.rotateX(Math.PI / 2);
  fuselageGeo.scale(0.92, 1.06, 1.0);
  const fuselage = new THREE.Mesh(fuselageGeo, whiteFuselageMat);
  fuselage.castShadow = true;
  fuselage.receiveShadow = true;
  bodyGroup.add(fuselage);

  // Sporty orange nose cowling ring + navy fuselage racing stripe
  const cowlGeo = new THREE.CylinderGeometry(0.6, 0.77, 1.15, 12);
  cowlGeo.rotateX(Math.PI / 2);
  cowlGeo.scale(0.93, 1.06, 1.0);
  const cowl = new THREE.Mesh(cowlGeo, orangeWingMat);
  cowl.position.set(0, 0, -3.65);
  cowl.castShadow = true;
  bodyGroup.add(cowl);

  const airIntake = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.55), darkMechMat);
  airIntake.position.set(0, -0.58, -3.7);
  bodyGroup.add(airIntake);

  // Side exhaust stacks
  for (const side of [-1, 1]) {
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.72, 6), darkMechMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.rotation.y = side * 0.14;
    exhaust.position.set(side * 0.68, -0.22, -3.05);
    bodyGroup.add(exhaust);

    // Racing stripe along fuselage flank
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 5.2), trimStripeMat);
    stripe.position.set(side * 0.72, 0.08, 0.1);
    bodyGroup.add(stripe);
  }

  // 2. Dark Navy Aerodynamic Cockpit Canopy + Frame Ribs
  const canopyGeo = new THREE.SphereGeometry(0.76, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
  canopyGeo.scale(0.84, 0.92, 2.25);
  const canopy = new THREE.Mesh(canopyGeo, navyCanopyMat);
  canopy.position.set(0, 0.56, -0.55);
  canopy.castShadow = true;
  bodyGroup.add(canopy);

  const canopyFrame = new THREE.Mesh(
    new THREE.TorusGeometry(0.64, 0.045, 6, 12, Math.PI),
    whiteFuselageMat
  );
  canopyFrame.position.set(0, 0.62, -0.95);
  bodyGroup.add(canopyFrame);

  // 3. Main Tapered Orange Wings (extruded airfoil-like profile)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -1.25);
  wingShape.lineTo(5.6, -0.62);
  wingShape.lineTo(5.75, 0.35);
  wingShape.lineTo(0, 0.85);
  wingShape.closePath();

  const wingExtrude = {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
  };

  const rightWingGeo = new THREE.ExtrudeGeometry(wingShape, wingExtrude);
  rightWingGeo.rotateX(Math.PI / 2);
  const rightWing = new THREE.Mesh(rightWingGeo, orangeWingMat);
  rightWing.position.set(0.35, -0.05, -0.65);
  rightWing.rotation.z = 0.045; // Subtle positive dihedral
  rightWing.castShadow = true;
  rightWing.receiveShadow = true;
  bodyGroup.add(rightWing);

  const leftWing = rightWing.clone();
  leftWing.scale.x = -1;
  leftWing.position.set(-0.35, -0.05, -0.65);
  leftWing.rotation.z = -0.045;
  bodyGroup.add(leftWing);

  // White accent stripes + colored wingtip pods + nav beacons
  for (const side of [-1, 1]) {
    const wStripe = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 1.32), whiteFuselageMat);
    wStripe.position.set(side * 3.85, 0.06, -0.82);
    wStripe.rotation.z = side * 0.045;
    bodyGroup.add(wStripe);

    const tipPod = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.92, 4, 8), trimStripeMat);
    tipPod.rotation.x = Math.PI / 2;
    tipPod.position.set(side * 6.08, 0.14, -0.78);
    bodyGroup.add(tipPod);

    const navLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 8),
      side < 0 ? wingtipLeftMat : wingtipRightMat
    );
    navLight.position.set(side * 6.18, 0.16, -1.25);
    bodyGroup.add(navLight);

    // Under-wing twin arcade blaster pods
    const gunPod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.1, 8), darkMechMat);
    gunPod.rotation.x = Math.PI / 2;
    gunPod.position.set(side * 2.15, -0.26, -1.35);
    bodyGroup.add(gunPod);
  }

  // 4. Animated Ailerons (pivoted along wing trailing edge)
  const createAileron = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 4.1, 0.06, -0.1);
    pivot.rotation.z = side * 0.045;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.12, 0.44), whiteFuselageMat);
    mesh.position.set(0, 0, 0.22);
    mesh.castShadow = true;
    pivot.add(mesh);
    bodyGroup.add(pivot);
    return pivot;
  };
  const leftAileron = createAileron(-1);
  const rightAileron = createAileron(1);

  // 5. Horizontal Stabilizers + Animated Elevator
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.14, 0.95), orangeWingMat);
  hStab.position.set(0, 0.22, 3.85);
  hStab.castShadow = true;
  bodyGroup.add(hStab);

  const elevator = new THREE.Group();
  elevator.position.set(0, 0.22, 4.32);
  const elevMesh = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.11, 0.45), whiteFuselageMat);
  elevMesh.position.set(0, 0, 0.22);
  elevator.add(elevMesh);
  bodyGroup.add(elevator);

  // 6. Vertical Tail Fin + Animated Rudder
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0);
  tailShape.lineTo(1.55, 0);
  tailShape.lineTo(1.15, 1.85);
  tailShape.lineTo(0.45, 1.85);
  tailShape.closePath();

  const tailFinGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  tailFinGeo.rotateY(Math.PI / 2);
  tailFinGeo.translate(-0.07, 0.22, 4.35);
  const tailFin = new THREE.Mesh(tailFinGeo, orangeWingMat);
  tailFin.castShadow = true;
  bodyGroup.add(tailFin);

  const rudder = new THREE.Group();
  rudder.position.set(0, 0.25, 4.38);
  const rudderMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.65, 0.5), whiteFuselageMat);
  rudderMesh.position.set(0, 0.85, 0.26);
  rudder.add(rudderMesh);
  bodyGroup.add(rudder);

  // 7. Spinning Propeller + Nose Spinner + Motion-Blur Disc
  const propeller = new THREE.Group();
  propeller.position.set(0, 0.02, -4.38);

  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.72, 10), trimStripeMat);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -0.22;
  propeller.add(spinner);

  for (let b = 0; b < 3; b++) {
    const bladePivot = new THREE.Group();
    bladePivot.rotation.z = (b / 3) * Math.PI * 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 0.04), darkMechMat);
    blade.position.y = 0.72;
    blade.rotation.y = 0.28;
    bladePivot.add(blade);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.045), orangeWingMat);
    tip.position.y = 1.32;
    tip.rotation.y = 0.28;
    bladePivot.add(tip);
    propeller.add(bladePivot);
  }
  bodyGroup.add(propeller);

  const propBlurDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.42, 20),
    new THREE.MeshBasicMaterial({
      color: 0xdff5ff,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  propBlurDisc.position.set(0, 0.02, -4.42);
  bodyGroup.add(propBlurDisc);

  // 8. Landing Gear Struts & Wheels (Tricycle sporty gear)
  const addWheelAssembly = (x: number, y: number, z: number, wheelRadius: number) => {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.95, 6), darkMechMat);
    strut.position.set(x, y + 0.42, z);
    bodyGroup.add(strut);

    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.22, 12),
      tireMat
    );
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, y, z);
    bodyGroup.add(wheel);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.48, wheelRadius * 0.48, 0.24, 10),
      whiteFuselageMat
    );
    hub.rotation.z = Math.PI / 2;
    hub.position.set(x, y, z);
    bodyGroup.add(hub);
  };
  addWheelAssembly(-1.35, -1.18, -0.75, 0.34);
  addWheelAssembly(1.35, -1.18, -0.75, 0.34);
  addWheelAssembly(0, -1.12, -3.1, 0.26);

  // 9. Boost Thruster Glow Cone
  const boostFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 2.8, 10),
    new THREE.MeshBasicMaterial({
      color: 0x78ffab,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  boostFlame.rotation.x = Math.PI / 2;
  boostFlame.position.set(0, -0.05, 5.9);
  boostFlame.scale.set(0.001, 0.001, 0.001);
  bodyGroup.add(boostFlame);

  return {
    root,
    bodyGroup,
    propeller,
    propBlurDisc,
    leftAileron,
    rightAileron,
    elevator,
    rudder,
    boostFlame,
    hitFlashMaterials: [whiteFuselageMat, orangeWingMat],
    gunMuzzles: [new THREE.Vector3(-2.15, -0.26, -2.05), new THREE.Vector3(2.15, -0.26, -2.05)],
  };
}

/**
 * Distinct original low-poly enemy interceptor aircraft in high-contrast crimson & charcoal livery.
 * Forward axis is -Z.
 */
export function createEnemyAircraftModel(): {
  root: THREE.Group;
  thruster: THREE.Mesh;
  materials: THREE.MeshStandardMaterial[];
} {
  const root = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x262d3a,
    roughness: 0.38,
    metalness: 0.45,
  });
  const crimsonMat = new THREE.MeshStandardMaterial({
    color: 0xe63946,
    roughness: 0.34,
    metalness: 0.22,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffa62b,
    emissive: 0xff5a1f,
    emissiveIntensity: 0.35,
    roughness: 0.14,
    metalness: 0.25,
    clearcoat: 1.0,
  });

  // Angular fuselage body
  const fuse = new THREE.Mesh(new THREE.ConeGeometry(0.95, 9.6, 6), hullMat);
  fuse.rotation.x = -Math.PI / 2;
  fuse.scale.set(1.15, 0.72, 1.0);
  fuse.castShadow = true;
  root.add(fuse);

  // Crimson forward nose cone
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.8, 6), crimsonMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0, -4.6);
  root.add(nose);

  // Swept delta wings (extruded)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -1.8);
  wingShape.lineTo(6.4, 1.6);
  wingShape.lineTo(5.9, 2.5);
  wingShape.lineTo(0, 1.2);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 1,
  });
  wingGeo.rotateX(Math.PI / 2);

  const rWing = new THREE.Mesh(wingGeo, crimsonMat);
  rWing.position.set(0.3, 0.0, 0.2);
  rWing.castShadow = true;
  root.add(rWing);

  const lWing = rWing.clone();
  lWing.scale.x = -1;
  lWing.position.set(-0.3, 0.0, 0.2);
  root.add(lWing);

  // Canard winglets near nose
  const canards = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.1, 0.65), crimsonMat);
  canards.position.set(0, 0.05, -2.5);
  root.add(canards);

  // Twin canted vertical tail stabilizers
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 1.55), hullMat);
    fin.position.set(side * 1.15, 0.85, 3.4);
    fin.rotation.z = -side * 0.28;
    fin.castShadow = true;
    root.add(fin);
  }

  // Amber glowing visor canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 8), canopyMat);
  canopy.scale.set(0.85, 0.65, 2.1);
  canopy.position.set(0, 0.55, -1.0);
  root.add(canopy);

  // Glowing orange-red jet thruster core
  const thruster = new THREE.Mesh(
    new THREE.ConeGeometry(0.52, 2.6, 8),
    new THREE.MeshBasicMaterial({
      color: 0xff6230,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  thruster.rotation.x = Math.PI / 2;
  thruster.position.set(0, 0, 5.8);
  root.add(thruster);

  // Slight scale up so enemy aircraft read crisply at aerial combat distances
  root.scale.setScalar(1.32);

  return { root, thruster, materials: [hullMat, crimsonMat] };
}
