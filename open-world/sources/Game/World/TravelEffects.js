import * as THREE from 'three/webgpu'

// Local particles follow the craft, keeping a fixed draw budget at any speed.
export class TravelEffects
{
    constructor(scene, tint, space = false)
    {
        this.space = space
        this.age = 0
        this.particles = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
            new THREE.MeshBasicMaterial({ color: tint, transparent: true, depthWrite: false }), space ? 96 : 72)
        this.particles.frustumCulled = false
        scene.add(this.particles)
        this.transform = new THREE.Object3D()
        this.light = new THREE.PointLight(tint, 0, 9)
        scene.add(this.light)
    }

    update(craft, speed, dt)
    {
        const power = Math.min(1, Math.abs(speed) / 139)
        this.age += dt * (.55 + power * 2.4)
        this.light.position.set(0, .35, 2.4).applyQuaternion(craft.quaternion).add(craft.position)
        this.light.intensity = 2 + power * (14 + 2 * Math.sin(this.age * 20))
        const mesh = this.particles
        mesh.position.copy(craft.position)
        mesh.quaternion.copy(craft.quaternion)
        mesh.material.opacity = this.space ? .2 + power * .46 : .34 + power * .28
        for(let i = 0; i < mesh.count; i++) {
            const t = (this.age + i * .618034) % 1
            const angle = i * 2.4
            if(this.space) {
                const r = 5 + i % 31
                this.transform.position.set(Math.sin(angle) * r, Math.cos(angle) * r, -84 + t * 94)
                this.transform.scale.set(.026, .026, .16 + power ** 3 * 1.65)
            } else {
                const spread = .12 + t * .6
                this.transform.position.set((i % 2 ? 1 : -1) + Math.cos(angle) * spread,
                    .13 + t * .6 + Math.sin(angle) * spread, 1.5 + t * (1 + power * 8))
                this.transform.scale.setScalar((1 - t) * (.04 + power * .16))
            }
            this.transform.updateMatrix()
            mesh.setMatrixAt(i, this.transform.matrix)
        }
        mesh.instanceMatrix.needsUpdate = true
    }
}
