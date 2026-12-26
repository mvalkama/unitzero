import * as THREE from 'three';
import { bench } from './bench';
import { GB } from '../src/core/geo'; import { toonVC } from '../src/core/materials';
const b = bench();
b.scene.add(new THREE.Mesh(new GB().box(4, 18, 4, 0xeeeeff, [0, 9, 0]).taper(6, 5, 4, .7, .7, 0x3355cc, [0, 20, 0]).build(), toonVC()));
