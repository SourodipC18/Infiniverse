import * as THREE from 'three/webgpu'

export class VehicleDamageEffects
{
    constructor(scene)
    {
        this.group = new THREE.Group()
        this.geometry = new THREE.IcosahedronGeometry(1, 1)
        this.nextEmission = 0
        this.nextParticle = 0
        this.particles = Array.from({ length: 32 }, () => {
            const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })
            const mesh = new THREE.Mesh(this.geometry, material)
            mesh.visible = false
            this.group.add(mesh)
            return { mesh, velocity: new THREE.Vector3(), age: 0, life: 0 }
        })
        scene.add(this.group)
    }

    update(craft, vehicle, ticker)
    {
        const { elapsed, delta } = ticker
        if(elapsed < vehicle.damageUntil && elapsed >= this.nextEmission)
        {
            const fire = elapsed < vehicle.fireUntil
            this.emit(craft, false)
            if(fire)
                this.emit(craft, true)
            this.nextEmission = elapsed + (fire ? 0.055 : 0.11)
        }

        for(const particle of this.particles)
        {
            const { mesh } = particle
            if(!mesh.visible)
                continue

            particle.age += delta
            const progress = particle.age / particle.life
            if(progress >= 1)
            {
                mesh.visible = false
                continue
            }

            mesh.position.addScaledVector(particle.velocity, delta)
            mesh.scale.setScalar(particle.fire ? 0.25 * (1 - progress * 0.8) : 0.18 + progress * 0.53)
            mesh.material.opacity = (particle.fire ? 0.95 : 0.57) * (1 - progress)
        }
    }

    emit(craft, fire)
    {
        const particle = this.particles[this.nextParticle]
        this.nextParticle = (this.nextParticle + 1) % this.particles.length
        const { mesh } = particle
        particle.fire = fire
        particle.age = 0
        particle.life = fire ? 0.38 : 1.5
        const side = Math.random() < 0.5 ? -1 : 1
        craft.localToWorld(mesh.position.set(side * 0.72, 0.43, 0.95))
        particle.velocity.set((Math.random() - 0.5) * 0.75, fire ? 2.5 : 1.6, (Math.random() - 0.5) * 0.75)
        const shade = fire ? (Math.random() < 0.5 ? '#ff9f2a' : '#ff5124') : '#746c74'
        mesh.material.color.set(shade).multiplyScalar(fire ? 2.5 : 1)
        mesh.visible = true
    }

    destroy()
    {
        this.group.removeFromParent()
        this.geometry.dispose()
        for(const { mesh } of this.particles)
            mesh.material.dispose()
    }
}
