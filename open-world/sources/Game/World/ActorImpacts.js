import * as THREE from 'three/webgpu'

const STEP = 1 / 60

// Simulate to rest at contact so a chunk can stream out mid-fall without
// losing the final position. Only the resting pose survives eviction.
function trajectory(member, direction, speed, heightAt, gravity, fatal)
{
    const origin = member.model.position
    const radius = member.species ? member.species.width * .46 : member.radius ? .16 : .23
    const transfer = 1 / (1 + (member.species?.mass ?? 75) / 550)
    const velocity = direction.clone().multiplyScalar(Math.min(12, speed * .46) * transfer)
    velocity.y = Math.min(4.6, speed * .17) * transfer
    const point = origin.clone()
    const frames = [point.clone()]
    let bounced = false
    for(let i = 0; i < 300; i++) {
        velocity.y -= gravity * STEP
        point.addScaledVector(velocity, STEP)
        const floor = heightAt(point.x, point.z) + radius
        if(point.y <= floor) {
            point.y = floor
            const slide = Math.max(0, 1 - STEP * (fatal ? 4.2 : 7))
            // Slide downhill along the local tangent, then settle under friction.
            const slopeX = (heightAt(point.x + .25, point.z) - floor + radius) * 4
            const slopeZ = (heightAt(point.x, point.z + .25) - floor + radius) * 4
            const tangent = (velocity.x * slopeX + velocity.z * slopeZ - velocity.y) / (1 + slopeX ** 2 + slopeZ ** 2)
            velocity.x = (velocity.x - tangent * slopeX) * slide
            velocity.z = (velocity.z - tangent * slopeZ) * slide
            if(!bounced && velocity.y < -2) {
                bounced = true
                velocity.y *= -.19
            } else {
                velocity.y = 0
                if(Math.hypot(velocity.x, velocity.z) < .32) velocity.set(0, 0, 0)
            }
        }
        frames.push(point.clone())
        if(velocity.lengthSq() < .008) break
    }
    return frames
}

export class ActorImpacts
{
    constructor(scene, tint = '#821d26', deaths = new Map())
    {
        this.deaths = deaths
        this.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4),
            new THREE.MeshLambertMaterial({ color: tint }), 96)
        this.drops.frustumCulled = false
        this.drops.count = 0
        scene.add(this.drops)
        this.particles = []
        this.transform = new THREE.Object3D()
        this.previous = null
    }

    track(member, id)
    {
        member.id = id
        const pose = this.deaths.get(id)
        if(pose) {
            member.dead = true
            member.model.position.copy(pose.position)
            member.model.quaternion.copy(pose.rotation)
        }
    }

    begin(position, dt, gravity = 9.81, driving = true)
    {
        const last = this.previous ?? position
        const dx = position.x - last.x, dz = position.z - last.z
        const length = Math.hypot(dx, dz)
        this.path = driving && length > .01 && length < 20 && dt > 0
            ? { x: last.x, y: last.y, z: last.z, dx, dz, dy: position.y - last.y, length, speed: length / dt }
            : null
        this.previous ??= new THREE.Vector3()
        this.previous.copy(position)
        this.drops.count = 0
        for(let i = this.particles.length - 1; i >= 0; i--) {
            const drop = this.particles[i]
            drop.life -= dt
            if(drop.life <= 0) {
                this.particles.splice(i, 1)
                continue
            }
            if(!drop.landed) {
                drop.velocity.y -= gravity * dt
                drop.position.addScaledVector(drop.velocity, dt)
                const floor = drop.ground(drop.position.x, drop.position.z) + .018
                if(drop.position.y <= floor) {
                    drop.position.y = floor
                    drop.landed = true
                    drop.size *= 1.65
                }
            }
            this.transform.position.copy(drop.position)
            const size = Math.min(1, drop.life * 2) * drop.size
            this.transform.scale.set(size, drop.landed ? .006 : size * 1.25, size)
            this.transform.updateMatrix()
            this.drops.setMatrixAt(this.drops.count++, this.transform.matrix)
        }
        if(this.drops.count) this.drops.instanceMatrix.needsUpdate = true
    }

    strike(member, ground, onHit, gravity)
    {
        const path = this.path, model = member.model
        if(!path || path.speed < 2.5) return
        const p = model.position
        const t = THREE.MathUtils.clamp(((p.x - path.x) * path.dx + (p.z - path.z) * path.dz) / path.length ** 2, 0, 1)
        const height = path.y + t * path.dy - p.y
        const dx = p.x - path.x - t * path.dx, dz = p.z - path.z - t * path.dz
        const species = member.species
        const cross = (path.dx * Math.cos(model.rotation.y) - path.dz * Math.sin(model.rotation.y)) / path.length
        const width = species ? .94 + .5 * Math.hypot(species.width * Math.sqrt(Math.max(0, 1 - cross ** 2)), species.length * cross)
            : member.radius ? 1.22 : 1.35
        const clearance = species ? species.legs + species.depth + .52 : member.radius ? 1.32 : 2
        if(height >= clearance || height < -.42 || Math.hypot(dx, dz) > width) return
        const forward = new THREE.Vector3(path.dx / path.length, 0, path.dz / path.length)
        const offset = (dz * forward.x - dx * forward.z) / width
        const speed = path.speed * (1 - .65 * offset ** 2)
        const direction = new THREE.Vector3(forward.x - forward.z * offset, 0, forward.z + forward.x * offset).normalize()
        const fatal = speed >= (member.radius ? 11 : 16)
        const frames = trajectory(member, direction, speed, ground, gravity, fatal)
        const start = model.quaternion.clone()
        const axis = new THREE.Vector3(direction.z, 0, -direction.x)
        const rotation = new THREE.Quaternion().setFromAxisAngle(axis, fatal ? Math.PI / 2 : Math.min(1.3, speed * .1)).multiply(start)
        member.hit = { frames, age: 0, start, rotation, fatal }
        if(fatal) this.deaths.set(member.id, { position: frames.at(-1), rotation })
        onHit(Math.min(1, speed / 28), species?.mass ?? (member.radius ? 6 : 75))
        if(speed < 8) return
        for(let i = 0; i < Math.min(14, speed * .58) && this.particles.length < 96; i++) {
            const point = p.clone()
            point.y += species ? species.legs + species.depth * .5 : member.radius ? .42 : .8
            const angle = 2.4 * i
            const velocity = direction.clone().multiplyScalar(.7 + Math.min(speed, 36) * .056)
            velocity.x += Math.cos(angle) * .8
            velocity.z += Math.sin(angle) * .8
            velocity.y = .3 + (i % 5) * .32
            this.particles.push({ position: point, velocity, life: 2.1 + (i % 4) * .3,
                size: .022 + i % 3 * .012, ground })
        }
    }

    update(member, dt, ground, onHit, gravity = 9.81)
    {
        if(member.dead) return true
        if(!member.hit) this.strike(member, ground, onHit, gravity)
        const hit = member.hit
        if(!hit) return false
        const { frames, rotation, start, fatal } = hit
        const { model } = member
        hit.age += dt
        const frame = Math.min(frames.length - 1, hit.age / STEP)
        const index = Math.floor(frame)
        model.position.lerpVectors(frames[index], frames[Math.ceil(frame)], frame - index)
        const fall = THREE.MathUtils.smoothstep(hit.age, 0, .35)
        model.quaternion.slerpQuaternions(start, rotation, fall)
        if(frame < frames.length - 1 || fall < 1) return true
        if(fatal) {
            member.dead = true
            member.hit = null
            return true
        }
        const recovery = THREE.MathUtils.smoothstep(hit.age - frame * STEP, .25, 1.6)
        model.quaternion.slerpQuaternions(rotation, start, recovery)
        model.position.lerp(frames[0], recovery)
        if(recovery === 1) member.hit = null
        return true
    }

    reset()
    {
        this.previous = this.path = null
        this.particles.length = this.drops.count = 0
    }
}
