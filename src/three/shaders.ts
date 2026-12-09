import * as THREE from 'three';

/**
 * Custom GLSL shader for animated electrical current flow along 3D TubeGeometry wires.
 * Renders glowing directional energy pulses with fresnel rim highlighting,
 * smooth velocity scaling with actual Amperage, and subtle 50Hz AC ripple.
 */
export function createCurrentFlowShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: 0 },
      uDirection: { value: 1 },
      uIntensity: { value: 0 },
      uColor: { value: new THREE.Color('#FFBE3D') },
      uRepeat: { value: 10.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpeed;
      uniform float uDirection;
      uniform float uIntensity;
      uniform vec3 uColor;
      uniform float uRepeat;

      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        if (uIntensity <= 0.01) discard;

        // Traveling energy packet along tube length (vUv.x)
        float phase = fract(vUv.x * uRepeat - uTime * uSpeed * uDirection);

        // Crisp asymmetric comet/chevron pulse shape (shows exact current direction!)
        float head = smoothstep(0.62, 0.96, phase) * smoothstep(1.0, 0.95, phase);
        float tail = smoothstep(0.18, 0.92, phase) * 0.45;
        float pulse = max(head, tail);

        // Subtle 50Hz AC vitality shimmer
        float acShimmer = 0.88 + 0.12 * sin(uTime * 18.0 + vUv.x * 24.0);

        // Soft glowing core + bright rim fresnel
        float ndotv = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 1.4) * 0.65 + 0.45;

        // Ambient energized glow + traveling pulse peaks
        float alpha = (0.14 + pulse * 0.92) * fresnel * acShimmer * uIntensity;
        vec3 col = mix(uColor, vec3(1.0, 0.98, 0.9), head * 0.65);

        gl_FragColor = vec4(col * (1.0 + head * 0.7), clamp(alpha, 0.0, 0.95));
      }
    `,
  });
}

/**
 * Custom GLSL shader for animated energized/hover ring around brass screw terminals.
 */
export function createTerminalRingShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#F59E0B') },
      uOpacity: { value: 0.0 },
      uPulseSpeed: { value: 3.5 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uPulseSpeed;
      varying vec2 vUv;

      void main() {
        if (uOpacity <= 0.01) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0 || r < 0.72) discard;

        float ring = smoothstep(0.72, 0.84, r) * smoothstep(1.0, 0.88, r);
        float pulse = 0.65 + 0.35 * sin(uTime * uPulseSpeed);
        gl_FragColor = vec4(uColor * 1.1, ring * pulse * uOpacity * 0.85);
      }
    `,
  });
}
