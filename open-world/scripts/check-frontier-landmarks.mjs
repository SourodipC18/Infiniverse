// Geometry/lifecycle integration check. Does not replace an in-game visual playtest.
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { SERVICE_ROUTES, serviceCurve } from '../sources/Game/World/FrontierTraffic.js'
import { DESTINATIONS, DRIVING_ROUTES, GARDEN_LAYOUT, GATEWAYS, HARBOR_CROSSINGS, HIGHWAYS, QUARRY_LAYOUT, RIDGE_LAYOUT, ROADSIDE_FRONTAGES, SIDE_ROADS, SOUTH_FIELD_LAYOUT, SPEED_PADS, STUNT_COURSES, activityPathDistance, gardenBedDistance, gatewayAt, gatewaySurfaceDistance, nearestRoad, pointAlongRoad, southFieldBedDistance, stuntPoint } from '../sources/Game/World/FrontierLayout.js'
import { SpeedPads, crossesSpeedPad } from '../sources/Game/World/SpeedPads.js'
import { FrontierGateways, gatewaySpeedLimit } from '../sources/Game/World/FrontierGateways.js'
globalThis.ProgressEvent = class { constructor(type, fields) { Object.assign(this, { type }, fields) } }
const root = new URL('../', import.meta.url)
async function loadGeometry(path) {
 const bytes=await fs.readFile(new URL(path,root)); const n=bytes.readUInt32LE(12)
 const data=JSON.parse(bytes.subarray(20,20+n)); const offset=20+n
 const bin=bytes.subarray(offset+8,offset+8+bytes.readUInt32LE(offset))
 data.buffers[0].uri=`data:application/octet-stream;base64,${bin.toString('base64')}`
 delete data.images; delete data.textures
 for(const mat of data.materials??[]) { const name=mat.name; for(const k of Object.keys(mat)) delete mat[k]; mat.name=name }
 return new GLTFLoader().parseAsync(JSON.stringify(data),'')
}
async function moduleUrl(path,replacements={}) {
 let source=await fs.readFile(new URL(path,root),'utf8')
 for(const [a,b] of Object.entries(replacements)) source=source.replace(a,b)
 source=source.replace(/from '([^']+)'/g,(all,spec)=> `from '${spec.startsWith('.')?new URL(spec,new URL(path,root)).href:import.meta.resolve(spec)}'`)
 return 'data:text/javascript;base64,'+Buffer.from(source).toString('base64')
}
const moduleFrom = async (path,replacements) => import(await moduleUrl(path,replacements))
const activitySource = await fs.readFile(new URL('sources/Game/World/FrontierActivities.js',root),'utf8')
const ip='const InteractivePoints = { ALIGN_LEFT: 0, STATE_CONCEALED: 0 }'
const activity=activitySource.replace("import { InteractivePoints } from '../InteractivePoints.js'",ip).replace("from 'three/webgpu'",`from '${import.meta.resolve('three/webgpu')}'`).replace("from './FrontierLayout.js'",`from '${new URL('sources/Game/World/FrontierLayout.js',root)}'`)
const activityUrl='data:text/javascript;base64,'+Buffer.from(activity).toString('base64')
const breakablesUrl = await moduleUrl('sources/Game/World/BreakableScenery.js', {
 "import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'": 'class MeshDefaultMaterial extends THREE.MeshBasicMaterial { constructor(){ super() } }'
})
const { BreakableScenery } = await import(breakablesUrl)
const {FrontierSites}=await moduleFrom('sources/Game/World/FrontierSites.js',{
 "import fontData from '../../data/fonts/helvetiker-bold.json'": `const fontData = ${await fs.readFile(new URL('sources/data/fonts/helvetiker-bold.json',root),'utf8')}`,
 "import { InteractivePoints } from '../InteractivePoints.js'":ip,
 "import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'":"class MeshDefaultMaterial extends THREE.MeshBasicMaterial { constructor() { super() } }",
 "import { FrontierActivities } from './FrontierActivities.js'":`import { FrontierActivities } from '${activityUrl}'`,
 "from './BreakableScenery.js'": `from '${breakablesUrl}'`
})
const frontierUrl=await moduleUrl('sources/Game/World/Frontier.js',{
 "import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'": '',
 "import { FrontierSites } from './FrontierSites.js'": '',
 "import { RoadFurniture } from './RoadFurniture.js'": '',
 "import { setSceneryInstance } from './BreakableScenery.js'": ''
})
const {Frontier}=await import(frontierUrl)
const ui={hidden:true,addEventListener(){},querySelector(){return {...this}}}
const points=new Set(),bodies=new Set()
const game={scene:new THREE.Scene(),resources:{areasModel:await loadGeometry('static/areas/areas.glb'),sceneryModel:await loadGeometry('static/scenery/scenery.glb'),floorSlabsTexture:new THREE.Texture()},
 materials:{updateObject(){}},world:{},domElement:{querySelector(){return ui}},inputs:{events:{on(){}},filters:new Set(['wandering']),interactiveButtons:{addItems(){},removeItems(){}}},
 interactivePoints:{create(...args){const p={args};points.add(p);return p},remove(p){points.delete(p)}},
 physics:{getPhysical(d){
  d.body = { userData: {}, enabled: true, setEnabled(value){ this.enabled = value }, setLinvel(){}, setAngvel(){},
   translation: () => d.position, rotation: () => d.rotation }
  bodies.add(d)
  return d
 },removePhysical(d){bodies.delete(d)}},RAPIER:{TriMeshFlags:{FIX_INTERNAL_EDGES:0}},ticker:{elapsed:0,deltaScaled:1/60,delta:1/60,events:{on(){}}},
 physicalVehicle:{moveTo(){},steadyBarrierImpact(){},wheels:{inContactCount:4},chassis:{physical:{body:{handle:0, linvel: () => ({ x: 0, z: 0 })}}}},
}
game.world.breakableScenery = new BreakableScenery(game)
const cube=new THREE.BoxGeometry(1,1,1),mat=new THREE.MeshBasicMaterial()
const frontier={game,registerTrees(){},vegetation:Array.from({length:3},()=>Array.from({length:4},()=>[cube,mat])),placeProp(group,n,x,y,z,angle=0){const m=new THREE.Mesh(cube,mat);m.position.set(x,y+(n==='fences'?1.04:0),z);m.rotation.y=angle;group.add(m);return m},fenceColliders:Frontier.prototype.fenceColliders,warningRing(p){const m=new THREE.Mesh(cube,mat);m.position.copy(p);return m},createHazard(group,p){return {mesh:this.placeProp(group,'crate',p.x,p.y,p.z),marker:new THREE.Object3D(),spent:false,delay:null}}}
for(const name of ['poleLights','fences','benches','lanterns']) game.world[name]={instancedGroup:{}}
const fenceBytes=await fs.readFile(new URL('static/fences/fences.glb',root))
const fenceDocument=JSON.parse(fenceBytes.subarray(20,20+fenceBytes.readUInt32LE(12)))
const fenceBox=fenceDocument.nodes.find(node=>node.name==='cuboid.114')
assert.ok(fenceBox)
game.world.fences.colliders=[{
 shape:'cuboid',parameters:fenceBox.scale.map(n=>n/2),
 position:new THREE.Vector3().fromArray(fenceBox.translation),quaternion:new THREE.Quaternion().fromArray(fenceBox.rotation??[0,0,0,1])
}]
const sites=new FrontierSites(game,frontier)
const scenery = Object.assign(Object.create(Frontier.prototype), { game, sites })
scenery.speedPads = new SpeedPads(game, sites.activities)
scenery.gateways = new FrontierGateways(game, sites.activities)
globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect(){}, fillText(){} }) }) }
game.player = { position: new THREE.Vector3() }
game.world.explosiveCrates = { playExplosionSound() {} }
let blasts = 0
let repairs = 0
game.physicalVehicle.repairDamage = () => { repairs++ }
game.world.fireballs = { create() { blasts++ } }
for(const [name,model] of Object.entries(sites.assets)) {
 assert.ok(model,`Missing ${name}`);assert.ok(model.userData.size.every(n=>Number.isFinite(n)&&n>0),`Bad bounds ${name}`)
 console.log(name,model.userData.size.map(n=>n.toFixed(2)).join(' × '))
}
for(const definition of DESTINATIONS) {
 const route = DRIVING_ROUTES[definition.id]
 let last = null
 for(const { road, from, to } of route.legs) {
  assert.ok(from >= 0 && from < to && to <= road.length)
  const start = pointAlongRoad(road,from)
  if(last) assert.ok(Math.hypot(last.x-start.x,last.z-start.z)<4,'Drive plans must join their roads')
  last = pointAlongRoad(road,to)
 }
 assert.ok(Math.hypot(last.x-definition.x,last.z-definition.z)<definition.radius)
 const site=sites.build(definition,{triangleHeightAt(){return 0.23}},new THREE.Group())
 assert.ok(site.group.children.length>15)
 for(const solid of site.solids) assert.ok(solid.parameters.flatMap(v=>ArrayBuffer.isView(v)?[...v]:v).every(Number.isFinite))
 site.group.updateMatrixWorld(true)
 const roofRay = new THREE.Raycaster()
 for(const roof of site.solids.filter(solid => solid.shape === 'hull')) {
  const { x,y,z } = roof.position
  const crest = roof.parameters[0][7]
  roofRay.set(new THREE.Vector3(definition.x + x, y+10, definition.z + z), new THREE.Vector3(0,-1,0))
  const hit = roofRay.intersectObjects(site.group.children,true)[0]
  assert.ok(hit && Math.abs(hit.point.y - y - crest) < 0.02, 'A roof ridge must align with collision')
 }
 const allGroups = sites.population.districts.get(definition.id)?.groups ?? []
 const populationGroups = allGroups.filter(group => group.kind)
 for(const { routines } of allGroups.filter(group => group.routines)) {
  for(const { role, stops } of routines) {
   for(const [index, [x, z]] of stops.entries()) {
    const [nextX, nextZ] = stops[index + 1] ?? [x, z]
    for(let i = 0; i <= 10; i++) {
     const px = x + (nextX - x) * i / 10
     const pz = z + (nextZ - z) * i / 10
     const road = nearestRoad(px, pz)
     const where = `${definition.name} ${role} near [${px.toFixed(2)}, ${pz.toFixed(2)}]`
     assert.ok(!road || road.distance >= (road.road.highway ? 6.1 : 2.45), `${where} approaches ${road?.road.id} at ${road?.distance.toFixed(2)} m`)
     assert.ok(activityPathDistance(definition, px, pz) > 4, `${where} intersects an activity route`)
     assert.ok(!sites.safety.blocksLane(px, pz), `${where} crosses a protected course or jump landing`)
     if(definition.id === 'circuit' || definition.id === 'overlook')
      assert.ok(sites.safety.spectatorArea(site, px, pz), `${where} leaves the viewing area`)
     for(const solid of site.solids) {
      if(solid.shape !== 'cuboid' || solid.category === 'floor') continue
      const offset = new THREE.Vector3(px - definition.x - solid.position.x, 0, pz - definition.z - solid.position.z)
      if(solid.quaternion) offset.applyQuaternion(solid.quaternion.clone().invert())
      const dx = Math.max(0, Math.abs(offset.x) - solid.parameters[0])
      const dz = Math.max(0, Math.abs(offset.z) - solid.parameters[2])
      assert.ok(Math.hypot(dx, dz) > 0.4, `${where} crosses solid scenery at [${solid.position.x + definition.x}, ${solid.position.z + definition.z}]`)
     }
    }
   }
  }
 }
 for(const { homes, radius } of populationGroups) {
  for(const [index, [x, z]] of homes.entries()) {
   for(const [otherX, otherZ] of homes.slice(index + 1))
    assert.ok(Math.hypot(x - otherX, z - otherZ) > radius * 2 + 1.65, 'Wildlife need room to move independently')
   const road = nearestRoad(x, z)
   assert.ok(road.distance - radius >= (road.road.highway ? 6 : 2.5), `${definition.name} habitat [${x}, ${z}] must clear vehicle lanes`)
   assert.ok(activityPathDistance(definition, x, z) > radius + 3, 'Wildlife must clear activity routes')
   for(const solid of site.solids) {
    if(solid.shape !== 'cuboid' || solid.category === 'floor') continue
    const offset = new THREE.Vector3(x - definition.x - solid.position.x, 0, z - definition.z - solid.position.z)
    if(solid.quaternion) offset.applyQuaternion(solid.quaternion.clone().invert())
    const dx = Math.max(0, Math.abs(offset.x) - solid.parameters[0])
    const dz = Math.max(0, Math.abs(offset.z) - solid.parameters[2])
    assert.ok(Math.hypot(dx, dz) > radius + 0.9, `${definition.name} habitat [${x}, ${z}] must clear solid scenery near [${solid.position.x + definition.x}, ${solid.position.z + definition.z}]`)
   }
  }
 }
 if(definition.id === 'harbor') {
  site.group.updateMatrixWorld(true)
  const ray = new THREE.Raycaster()
  for(const { offset, width, label } of HARBOR_CROSSINGS) {
   const deck = site.solids.find(solid => solid.category === 'floor' && solid.position.x === 0 && solid.position.z === offset)
   assert.ok(deck, label + ' needs a driveable deck')
   for(const dx of [-10.8, -8, -3, 0, 3, 8, 10.8]) {
    for(const dz of [-(width / 2 - 0.5), 0, width / 2 - 0.5]) {
     ray.set(new THREE.Vector3(definition.x + dx, 10, definition.z + offset + dz), new THREE.Vector3(0, -1, 0))
     const hit = ray.intersectObjects(site.group.children, true).find(hit => hit.object.visible)
     assert.ok(hit && Math.abs(hit.point.y - (deck.position.y + deck.parameters[1])) < 0.03, label + ' deck and collision must align')
    }
   }
  }
  const dockingDecks = site.solids.filter(solid => solid.category === 'floor' && Math.abs(solid.position.z) === 10)
  assert.equal(dockingDecks.length, 4)
  for(const dock of dockingDecks) {
   const { x, z } = dock.position
   const outer = x + Math.sign(x) * (dock.parameters[0] - 0.7)
   const blockingRails = site.solids.filter(solid =>
    solid.category === 'object' &&
    Math.abs(solid.position.x - outer) < solid.parameters[0] &&
    Math.abs(solid.position.z - z) < solid.parameters[2] + 0.6)
   assert.equal(blockingRails.length, 0, 'The bank-side dock entrance must stay open')
  }
  console.log('All three harbor decks align with collision across their full lanes, and four dock entrances are open')
 }
 if(definition.id === 'fields') {
  site.group.updateMatrixWorld(true)
  const ray = new THREE.Raycaster()
  const { canal, crossings, pickup, market, southYard } = SOUTH_FIELD_LAYOUT
  for(const { x, span, width, label } of crossings) {
   const deck = site.solids.find(solid => solid.category === 'floor' && solid.position.x === x && solid.position.z === canal.z)
   assert.ok(deck, label + ' needs a collision deck')
   for(const lateral of [-width / 2 + 0.5, 0, width / 2 - 0.5]) {
    for(const longitudinal of [-span / 2 + 0.15, -3, 0, 3, span / 2 - 0.15]) {
     const origin = new THREE.Vector3(longitudinal, 10, lateral).applyQuaternion(deck.quaternion)
     origin.x += definition.x + x
     origin.z += definition.z + canal.z
     ray.set(origin, new THREE.Vector3(0, -1, 0))
     const hit = ray.intersectObjects(site.group.children, true).find(hit => hit.object.visible)
     assert.ok(hit && Math.abs(hit.point.y - (deck.position.y + deck.parameters[1])) < 0.03, label + ' deck and collision must align')
    }
   }
  }
  assert.ok(site.points.some(({ args }) => args[1] === 'Market Produce Delivery'))
  site.points[0].args[4]()
  assert.match(sites.activities.text.textContent, /Farm pickup yard/)
  site.points[1].args[4]()
  assert.match(sites.activities.text.textContent, /Market drop-off/)
  for(const pad of [pickup, market, southYard]) {
   const road = nearestRoad(definition.x + pad.x, definition.z + pad.z)
   assert.ok(road.distance < pad.halfWidth, 'The yard must connect to a road')
   for(const solid of site.solids.filter(solid => solid.category === 'object' && solid.shape === 'cuboid')) {
    const offset = new THREE.Vector3(pad.x - solid.position.x, 0, pad.z - solid.position.z)
    if(solid.quaternion) offset.applyQuaternion(solid.quaternion.clone().invert())
    assert.ok(Math.hypot(Math.max(0, Math.abs(offset.x) - solid.parameters[0]),
     Math.max(0, Math.abs(offset.z) - solid.parameters[2])) > 3.6, 'The yard needs room to turn')
   }
  }
  console.log('Both irrigation bridges align with collision and all three farm yards have room to turn')
 }
 if(definition.id === 'quarry') {
  const { floor, workshop, overlook, reserve } = QUARRY_LAYOUT
  const wallSections = site.solids.filter(solid => solid.parameters[2] === 0.46)
  assert.equal(wallSections.length, 20)
  const ray = new THREE.Raycaster()
  site.group.updateMatrixWorld(true)
  for(const wall of wallSections) {
   const { x, y, z } = wall.position
   ray.set(new THREE.Vector3(definition.x + x, 15, definition.z + z), new THREE.Vector3(0, -1, 0))
   const hit = ray.intersectObjects(site.group.children, true)[0]
   assert.ok(hit && Math.abs(hit.point.y - (y + wall.parameters[1])) < 0.02, 'Retaining-wall caps must match their colliders')
  }
  for(const pad of [floor, workshop, overlook]) {
   const road = nearestRoad(definition.x + pad.x, definition.z + pad.z)
   assert.ok(road.distance < pad.halfWidth, 'The stopping area must connect to the haul road')
   for(const solid of site.solids.filter(solid => solid.shape === 'cuboid')) {
    const offset = new THREE.Vector3(pad.x - solid.position.x, 0, pad.z - solid.position.z)
    if(solid.quaternion) offset.applyQuaternion(solid.quaternion.clone().invert())
    assert.ok(Math.hypot(Math.max(0, Math.abs(offset.x) - solid.parameters[0]),
     Math.max(0, Math.abs(offset.z) - solid.parameters[2])) > 4, 'The stopping area needs room to turn')
   }
  }
  assert.ok(nearestRoad(definition.x + reserve.x, definition.z + reserve.z).distance > 20, 'The stunt reservation must be clear of through roads')
  site.points[1].args[4]()
  assert.match(sites.activities.text.textContent, /Turn here/)
  site.points.find(point=>point.args[1]==='Workshop repair bay').args[4]()
  assert.equal(repairs,1)
  console.log('Quarry retaining walls align with collision and the lower bench has room to turn back')
 }
 console.log(definition.name,JSON.stringify({objects:site.group.children.length,colliders:site.solids.length,animals:populationGroups.reduce((count, group) => count + group.homes.length, 0),gates:site.gates.length,crates:site.hazards.length+site.freeHazards.length}))
 const roadTests = {
  market: road => road.id === 'east' || road.id.startsWith('village-'),
  ridge: road => road.id === 'north-ridge' || road.id.startsWith('north-lodge-'),
  fields: road => road.id === 'south-flats' || road.id.startsWith('south-farm-'),
  quarry: road => road.id === 'west-shelf' || road.id.startsWith('quarry-'),
  circuit: road => ['park-bypass', 'meadow-arrival', 'east-districts', 'island-stunt'].includes(road.id)
 }
 if(roadTests[definition.id]) {
  const districtRoads = [...HIGHWAYS, ...SIDE_ROADS].filter(roadTests[definition.id])
  for(const road of districtRoads) {
   const start = road.highway ? 201 : 0
   const end = road.highway ? 282 : road.length
   for(let station = start; station <= end; station += 0.5) {
    const { x, z } = pointAlongRoad(road, station)
    if(definition.id === 'fields')
     assert.ok(southFieldBedDistance(x, z) > 2.4, 'Southern roads must clear the planted rows')
    if(definition.id === 'circuit')
     assert.ok(activityPathDistance(definition, x, z) > 13, 'Public roads must stay clear of Meadow time-trial gates')
    for(const solid of site.solids) {
     if(solid.shape !== 'cuboid' || solid.category === 'floor')
      continue
     const offset = new THREE.Vector3(x - definition.x - solid.position.x, 0, z - definition.z - solid.position.z)
     if(solid.quaternion)
      offset.applyQuaternion(solid.quaternion.clone().invert())
     const edgeX = Math.max(0, Math.abs(offset.x) - solid.parameters[0])
     const edgeZ = Math.max(0, Math.abs(offset.z) - solid.parameters[2])
     assert.ok(Math.hypot(edgeX, edgeZ) > 1.65, `${definition.name} obstruction on ${road.id} at ${station} m near [${solid.position.x}, ${solid.position.z}]`)
    }
   }
  }
  if(definition.id === 'ridge') {
   const { overlook } = RIDGE_LAYOUT
   const arrival = nearestRoad(site.start.x, site.start.z)
   assert.equal(arrival.road.id, 'north-lodge-trail')
   assert.ok(arrival.distance < 1.8)
   assert.equal(nearestRoad(overlook.x, overlook.z).road.id, 'north-lodge-lookout')
   assert.ok(site.points.some(({ args }) => args[1] === 'Lookout board'))
   assert.ok(site.points.some(({ args }) => args[1] === 'Ridge Hill Climb'))
  }
  console.log(definition.name + ' roads clear of solid scenery')
 }
 if(definition.id === 'grove') {
  const arrival = new THREE.Vector3(definition.x + definition.start[0], 0.23, definition.z + definition.start[1])
  assert.ok(arrival.distanceTo(site.start) > 25, 'The challenge entrance needs a separate start')
  const localRoads = SIDE_ROADS.filter(road => road.id.startsWith('garden-'))
  for(const road of localRoads) {
   for(let station = 0; station <= road.length; station += 0.5) {
    const { x, z } = pointAlongRoad(road, station)
    for(const solid of site.solids) {
     if(solid.shape !== 'cuboid')
      continue
     const offset = new THREE.Vector3(x - definition.x - solid.position.x, 0, z - definition.z - solid.position.z)
     if(solid.quaternion) offset.applyQuaternion(solid.quaternion.clone().invert())
     assert.ok(Math.hypot(Math.max(0, Math.abs(offset.x) - solid.parameters[0]),
      Math.max(0, Math.abs(offset.z) - solid.parameters[2])) > 1.65, 'Garden access obstruction on ' + road.id)
    }
    for(const orchardX of GARDEN_LAYOUT.orchardColumns) {
     for(const orchardZ of GARDEN_LAYOUT.orchardRows)
      assert.ok(Math.hypot(x - definition.x - orchardX, z - definition.z - orchardZ) > 3.1, 'A garden access lane must clear all trunks')
    }
   }
  }
  const chunks = [{ frontier: { site, hazards: [] } }]
  const waitAt = (position, frames) => {
   game.player.position.copy(position)
   for(let i=0; i<frames; i++){
    game.ticker.elapsed += game.ticker.delta
    scenery.update(chunks)
   }
  }
  waitAt(site.hazards[0].mesh.position, 80)
  assert.equal(blasts, 0)
  sites.activities.start(site)
  waitAt(site.hazards[0].mesh.position, 80)
  assert.equal(blasts, 3)
  assert.ok(sites.activities.active)
  waitAt(site.hazards[3].mesh.position, 80)
  assert.equal(blasts, 6)
  assert.equal(sites.activities.active, null)
  assert.equal(sites.activities.resultSite, site)
  sites.activities.start(site)
  assert.ok(site.hazards.every(crate => !crate.spent && crate.mesh.visible))
  assert.ok(sites.safety.blocksMeteor(site.start.x, site.start.z))
  waitAt(site.hazards[0].mesh.position, 1)
  assert.ok(site.hazards[0].delay > 0)
  sites.onRespawn()
  assert.equal(sites.activities.active, null)
  assert.ok(site.hazards.every(crate => crate.delay === null && !crate.marker.visible))
  waitAt(site.hazards[0].mesh.position, 35)
  assert.equal(blasts, 6, 'The abandoned chain must disarm before returning to free roam')
  console.log('Cherry Gardens roads clear structures and trunks. Both crate chains complete and retry rearms six crates.')
 }
 if(site.gates.length && !STUNT_COURSES[definition.id] && !site.route) {
  const { population, activities, safety } = sites
  for(const gate of site.gates)
   assert.ok(safety.blocksMeteor(gate.position.x, gate.position.z), 'Gate lanes must be protected')
  for(const ramp of site.ramps) {
   const landingX = ramp.x + Math.cos(ramp.angle) * (ramp.length + 8)
   const landingZ = ramp.z - Math.sin(ramp.angle) * (ramp.length + 8)
   assert.ok(safety.blocksLane(landingX, landingZ), 'Ramp landings must be protected')
  }
  population.update(site.start, 0.05)
  const crowd = population.districts.get(definition.id).groups.filter(group => group.routines).flatMap(group => group.members)
  assert.ok(crowd.length > 0)
  const free = site.freeHazards[0]
  if(free) { free.delay = 0.01; free.marker.visible = true }
  activities.start(site)
  assert.ok(!free || (free.delay === null && !free.marker.visible))
  const ages = crowd.map(member => member.routineAge)
  population.update(site.start, 0.05, undefined, site)
  assert.deepEqual(crowd.map(member => member.routineAge), ages, 'Spectators should watch during the run')
  activities.update(site.start.clone().setX(definition.x + definition.radius + 22))
  assert.equal(activities.active, null)
  assert.equal(activities.resultSite, site)
  for(let i = 0; i < 4; i++) population.update(site.start, 0.05)
  assert.ok(crowd.every((member, i) => member.routineAge > ages[i]), 'Spectators should resume after abandonment')
  activities.start(activities.resultSite)
  for(const gate of site.gates) {
   activities.previous.copy(gate.position)
   activities.update(gate.position.clone().setY(Math.max(3, gate.height + 1)))
  }
  assert.equal(activities.active, null)
  assert.equal(activities.resultSite, site)
  assert.ok(site.gates.every(gate => !gate.marker.visible))
 }
 if(site.route) {
  const { activities, safety } = sites
  const { id } = site.definition
  activities.start(site)
  assert.ok(safety.blocksLane(site.gates[0].position.x, site.gates[0].position.z))
  for(const gate of site.gates) {
   const position = gate.position.clone().add(new THREE.Vector3(0, 1.1, 0))
   for(const solid of site.solids.filter(solid => solid.shape === 'cuboid' && solid.category === 'object')) {
    const offset = new THREE.Vector3(position.x - definition.x - solid.position.x, 0, position.z - definition.z - solid.position.z)
    if(solid.quaternion) offset.applyQuaternion(solid.quaternion.clone().invert())
    assert.ok(Math.hypot(Math.max(0, Math.abs(offset.x) - solid.parameters[0]),
      Math.max(0, Math.abs(offset.z) - solid.parameters[2])) > 1, `${id} gate [${position.x}, ${position.z}] needs a clear lane`)
   }
   activities.previous.copy(position)
   if(gate.stop) {
    game.physicalVehicle.xzSpeed = 5
    activities.update(position)
    assert.ok(activities.active, 'Delivery requires a complete stop')
    game.physicalVehicle.xzSpeed = 0
   }
   activities.update(position)
  }
  assert.equal(activities.active, null)
  assert.equal(activities.resultSite, site)
  assert.match(activities.text.textContent, site.route.delivery ? /^Delivered/ : /^Complete/)
  assert.ok(site.gates.every(({ marker }) => !marker.visible))
  activities.start(site)
  assert.equal(activities.active.index, 0)
  sites.onRespawn()
  activities.discover(id)
  const count = activities.discoveries.size
  activities.discover(id)
  assert.equal(activities.discoveries.size, count, 'Discovery progress cannot count twice')
 }
 if(STUNT_COURSES[definition.id]) {
  const { activities, safety } = sites
  for(const gate of site.gates) assert.ok(safety.blocksMeteor(gate.position.x, gate.position.z))
  activities.start(site)
  for(const gate of site.gates) {
   const index = activities.active.index
   const pass = height => {
    activities.previous.copy(gate.position)
    activities.update(gate.position.clone().setY(height))
   }
   if(Number.isFinite(gate.height)) {
    game.physicalVehicle.wheels.inContactCount = 4
    pass(gate.height + 0.1)
    assert.equal(activities.active.index, index, 'A grounded pass cannot tick an aerial gate')
    game.physicalVehicle.wheels.inContactCount = 0
    pass(gate.height - 0.1)
    assert.equal(activities.active.index, index, 'A low pass cannot tick an aerial gate')
   }
   if(gate.landing) {
    game.physicalVehicle.wheels.inContactCount = 0
    pass(gate.position.y + 1.5)
    assert.equal(activities.active.index, index, 'The final Ridge Drop gate requires a landing')
   }
   if(gate.barrier) {
    const item = gate.barrier
    pass(1.6)
    assert.equal(activities.active.index, index, 'A bypass cannot tick a break-through gate')
    const hit = (speed, force) => {
     item.intact.onCollision(force, null, game.physicalVehicle.chassis.physical.body, { x: speed, z: 0 }, { x: 1, z: 0 })
     game.world.breakableScenery.resolveBarrierImpacts()
    }
    hit(4, 20)
    assert.ok(item.cracked && item.intact.body.enabled && !item.broken)
    hit(9, 40)
    assert.ok(item.broken && !item.intact.body.enabled && item.pieces.length === 6)
   }
   game.physicalVehicle.wheels.inContactCount = gate.airborne ? 0 : 4
   pass(Math.max(1.6, gate.height + 0.1))
  }
  assert.equal(activities.active, null)
  assert.equal(activities.resultSite, site)
  activities.start(site)
  assert.ok(site.barriers.every(({ broken, intact, pieces }) => !broken && intact.body.enabled && !pieces.length))
  sites.onRespawn()
  assert.equal(activities.active, null)
 }
 sites.unload(site);assert.equal(points.size,0);assert.equal(bodies.size,0);assert.equal(sites.loadedSites.size,0)
}
console.log('PASS: source assets, finite transforms/colliders, clear habitats, gate completion and cleanup')
console.log('PASS: spectator boundaries, course and landing protection, abandonment, retry, finish, and respawn')
console.log('PASS: four regional activities, stationary delivery, and discovery progress')

const { StreamedTerrain } = await moduleFrom('sources/Game/World/StreamedTerrain.js', {
 "from './Frontier.js'": `from '${frontierUrl}'`,
 "import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'": 'class MeshDefaultMaterial extends THREE.MeshBasicMaterial { constructor() { super() } }',
 "import { SURFACE_GRID_SIZE, SURFACE_CELL_SIZE, SURFACE_MIN_HEIGHT, SURFACE_HEIGHT_RANGE } from '../Terrain.js'":
  'const SURFACE_GRID_SIZE=256, SURFACE_CELL_SIZE=1.5, SURFACE_MIN_HEIGHT=-1.5, SURFACE_HEIGHT_RANGE=13',
 'new Frontier(game)': 'game.frontier'
})
const camera = new THREE.Vector3()
const position = new THREE.Vector3()
const velocity = new THREE.Vector3()
const roadGroups = new Set()
Object.assign(game, {
 scene: new THREE.Scene(), water: { surfaceElevation: -0.3 },
 terrain: { size: 192, terrainNode() { return {} }, frontierSurface: { image: { data: new Uint8Array(256 * 256 * 4) } } },
 view: { optimalArea: { position: camera, radius: 30 } },
 ticker: { events: { on(){} } },
 frontier: scenery
})
game.physicalVehicle.chassis = { physical: { body: { translation: () => position, linvel: () => velocity } } }
Object.assign(scenery, {
 vegetation: frontier.vegetation,
 placeProp: frontier.placeProp,
 registerTrees() {},
 roads: {
  buildIslandApproaches() {},
  populate(group) {
   roadGroups.add(group)
   return () => assert.ok(roadGroups.delete(group))
  }
 }
})
const terrain = new StreamedTerrain(game,new Float32Array(129 * 129),128,null)
const move = (x,z,speed=0) => {
 position.set(x,0,z)
 camera.copy(position)
 velocity.set(speed,0,0)
 terrain.update()
}
const updatePopulation = (x, z) => {
 move(x, z)
 sites.population.update(position, 1 / 60)
}
const activePopulation = id => sites.population.districts.get(id)?.groups.filter(group => group.kind).flatMap(group => group.members) ?? []
const activeResidents = id => sites.population.districts.get(id)?.groups.filter(group => group.routines).flatMap(group => group.members) ?? []
const assertPopulationBudget = () => {
 const groups = [...sites.population.districts.values()].flatMap(district => district.groups)
 assert.ok(groups.reduce((total, group) => total + group.members.length, 0) <= 24)
}
const assertGrounded = (animals, lift = 0) => {
 for(const { model } of animals) {
  const { x, y, z } = model.position
  const ground = terrain.triangleHeightAt(x, z)
  assert.ok(ground > game.water.surfaceElevation, 'Wildlife homes must be on dry ground')
  assert.ok(Math.abs(y - ground - lift) < 1e-6, 'Wildlife must spawn at the terrain height')
 }
}
updatePopulation(138, 50)
const harborAnimals = activePopulation('harbor')
assert.equal(harborAnimals.length, 6)
assertGrounded(harborAnimals)
assert.equal(activePopulation('market').length, 0)
assert.equal(activeResidents('harbor').length, 5)
assertGrounded(activeResidents('harbor'))
const initialHomes = harborAnimals.map(({ model }) => model.position.toArray())
const firstAnimal = harborAnimals[0]
updatePopulation(firstAnimal.homeX, firstAnimal.homeZ - 1)
assert.ok(!firstAnimal.reaction, 'A stopped hovercraft must not startle wildlife')
sites.population.update(position, 0.05, { x: 0, z: 3 })
assert.ok(firstAnimal.reaction, 'An approaching hovercraft must startle wildlife')
updatePopulation(182, 57)
assert.equal(activePopulation('harbor').length, 6)
const marketAnimals = activePopulation('market')
assert.equal(marketAnimals.length, 3)
assertGrounded(marketAnimals)
assert.equal(activeResidents('market').length, 10)
assertGrounded(activeResidents('market'))
updatePopulation(235, 57)
assert.equal(activePopulation('harbor').length, 0)
assert.ok(harborAnimals.every(({ model }) => !model.parent))
assert.equal(activePopulation('market')[0], marketAnimals[0])
const villageResidents = activeResidents('market')
const firstPoses = villageResidents.map(({ model }) => model.position.toArray())
const [shopkeeper] = villageResidents
const shopkeeperPosition = shopkeeper.model.position.clone()
for(const speed of [2, 15, 135]) {
 const origin = shopkeeperPosition.clone().add(new THREE.Vector3(-Math.min(speed * 0.6, 24), 0, -0.5))
 sites.population.update(origin, 0.05, { x: speed, z: 0 })
 assert.ok(shopkeeper.reaction, `Resident must notice an approaching hovercraft at ${speed} m/s`)
 assert.ok(shopkeeper.reaction.refuge[1] >= shopkeeper.reaction.origin[1], 'A refuge must stay on the same side of the projected path')
 const oldAge = shopkeeper.routineAge
 for(let i = 0; i < 80; i++) sites.population.update(origin, 0.05)
 assert.ok(!shopkeeper.reaction && shopkeeper.routineAge > oldAge, 'Residents resume their routines once the hovercraft is stopped')
}
sites.population.addImpact(shopkeeper.model.position.clone().add(new THREE.Vector3(-1, 0, -2)))
sites.population.update(position, 0.05)
assert.ok(shopkeeper.reaction, 'Nearby meteor impacts startle residents')
for(let i = 0; i < 80; i++) sites.population.update(position, 0.05)
assert.ok(!shopkeeper.reaction)
console.log('PASS: parked, approaching, and passing hovercraft plus nearby meteor reactions and recovery')
const distinctMoveFrames = new Set()
const residentsSeenWalking = new Set()
for(let frame = 0; frame < 60 * 45; frame++) {
 sites.population.update(position, 1 / 60)
 const moving = villageResidents.filter(({ model }, index) => Math.hypot(model.position.x - firstPoses[index][0], model.position.z - firstPoses[index][2]) > 0.2)
 distinctMoveFrames.add(moving.length)
 for(const resident of moving) residentsSeenWalking.add(resident)
 for(const [index, { model }] of villageResidents.entries()) {
  for(const other of villageResidents.slice(index + 1))
   assert.ok(model.position.distanceTo(other.model.position) > 0.55, 'Village routes must avoid overlapping residents')
 }
}
assert.ok(distinctMoveFrames.size > 3, 'Residents should move on staggered schedules')
assert.equal(residentsSeenWalking.size, villageResidents.length)
updatePopulation(138, 50)
assert.deepEqual(activePopulation('harbor').map(({ model }) => model.position.toArray()), initialHomes)
assert.equal(activePopulation('market').length, 0)
assert.ok(marketAnimals.every(({ model }) => !model.parent))
assert.ok(villageResidents.every(({ model }) => !model.parent))
const returnedAnimals = activePopulation('harbor')
updatePopulation(35, 0)
assert.ok(!sites.population.districts.has('harbor'))
assert.ok(returnedAnimals.every(({ model }) => !model.parent))
updatePopulation(320, -4)
assert.equal(activePopulation('grove').length, 7)
assertGrounded(activePopulation('grove').slice(0, 4))
assertGrounded(activePopulation('grove').slice(4), 0.12)
console.log('PASS: adjacent wildlife groups stream, remain grounded, unload, and return at the same homes')

for(const [id, approaches] of [
 ['grove', [[333, 16], [319, 5]]],
 ['fields', [[128, 825], [127, 844]]]
]) {
 for(const [x, z] of approaches) {
  updatePopulation(x, z)
  const cats = activePopulation(id).filter(animal => animal.forage)
  assert.equal(cats.length, 4)
  const behavior = new Map(cats.map(animal => [animal, new Set()]))
  const groundHeight = home => terrain.triangleHeightAt(home.homeX, home.homeZ)
  for(let frame = 0; frame < 360; frame++) {
   sites.population.update(position, 0.05)
   for(const [a, states] of behavior) {
    const { x, y, z } = a.model.position
    const ground = terrain.triangleHeightAt(x, z)
    assert.ok(ground > game.water.surfaceElevation + 0.15 && Math.abs(ground - groundHeight(a)) < 0.45)
    assert.ok(y >= ground && y - ground < 0.13, 'A walking cat must follow the terrain')
    const { road, distance } = nearestRoad(x, z)
    assert.ok(distance > (road.highway ? 6 : 2.5), 'A cat must stay outside the driveable lane')
    assert.ok(southFieldBedDistance(x, z) > 0.9 && gardenBedDistance(x, z) > 0.9, 'Wildlife may not enter crop beds')
    if(Math.hypot(x - a.homeX, z - a.homeZ) < 0.08 && a.model.scale.y < 0.61) states.add('rest')
    if(Math.hypot(x - a.homeX - a.forage[0], z - a.homeZ - a.forage[1]) < 0.08) states.add('forage')
   }
  }
  assert.ok([...behavior.values()].every(states => states.size === 2), `${id} cats must forage and return to rest at [${x}, ${z}]`)
  move(9000, 9000)
  assert.ok(cats.every(({ model }) => !model.parent))
 }
}
console.log('PASS: orchard and field cats forage and regroup on dry ground, clear of lanes and crop beds')

for(const [id, x, z, lift] of [
 ['harbor', 124, 58, 0],
 ['forest-pullout', 96, -339, 0.12],
 ['overlook', 300, -56, 0.12]
]) {
 updatePopulation(x, z)
 const members = activePopulation(id).filter(animal => animal.forage)
 assert.equal(members.length, 3)
 assertGrounded(members, lift)
 const initial = members.map(({ model }) => model.position.toArray())
 let elevated = false
 for(let frame = 0; frame < 360; frame++) {
  sites.population.update(position, 0.05)
  for(const { model, homeX, homeZ } of members) {
   const { x, y, z } = model.position
   const ground = terrain.triangleHeightAt(x, z)
   const homeGround = terrain.triangleHeightAt(homeX, homeZ)
   const road = nearestRoad(x, z)
   assert.ok(ground > game.water.surfaceElevation + 0.15 && Math.abs(ground - homeGround) < 0.65)
   assert.ok(Math.hypot(x - homeX, z - homeZ) < 2)
   assert.ok(road.distance >= (road.road.highway ? 6 : 2.5), `${id} must stay off vehicle lanes`)
   elevated ||= y - ground > 0.28
  }
 }
 assert.equal(elevated, lift > 0, 'Owls hop above the ground during their patrol')
 move(9000, 9000)
 assert.ok(members.every(({ model }) => !model.parent))
 assert.ok(!sites.population.districts.has(id))
 updatePopulation(x, z)
 const returning = activePopulation(id).filter(animal => animal.forage)
 assert.deepEqual(returning.map(({ model }) => model.position.toArray()), initial)
}
console.log('PASS: forest, overlook, and harbor groups stay within their habitats and restore on return')

move(9000, 9000)
updatePopulation(158, 44)
assert.equal(activeResidents('market').length, 0, 'Market Square should remain unloaded from the harbor at a stop')
move(158, 44, 500 / 3.6)
sites.population.update(position, 0.05, velocity)
assert.equal(activeResidents('market').length, 10, 'Boost should preload the Crossroads groups from the approach')
const preloaded = activeResidents('market')[0]
updatePopulation(235, 57)
assert.equal(activeResidents('market')[0], preloaded, 'Driving into the square must keep the preloaded crowd')
game.view.optimalArea.radius = 12
updatePopulation(283, 66)
const ageBefore = preloaded.routineAge
sites.population.update(position, 0.02)
assert.equal(preloaded.routineAge, ageBefore, 'Distant resident updates should be batched')
for(let i = 0; i < 8; i++) sites.population.update(position, 0.02)
assert.ok(preloaded.routineAge > ageBefore, 'Offscreen residents retain their routines')
game.quality = { level: 1 }
updatePopulation(235, 57)
assert.equal(activeResidents('market').length, 10)
assert.equal(activePopulation('market').length, 3)
const loadedCount = [...sites.population.districts.values()].flatMap(district => district.groups).reduce((sum, group) => sum + group.members.length, 0)
assert.ok(loadedCount <= 20, 'Touch profile must respect its lower population cap')
assert.equal(preloaded.model.getObjectByName('leftLeg').castShadow, false)
assert.equal(preloaded.model.getObjectByName('body').castShadow, true)
game.quality.level = 0
game.view.optimalArea.radius = 30
move(9000, 9000)
console.log('PASS: boost lookahead, in-view group retention, distant update cadence, and touch budget')

for(const { id, x, z } of DESTINATIONS) {
 if(STUNT_COURSES[id])
  continue
 move(x, z)
 const groups = sites.population.districts.get(id).groups.filter(group => group.routines)
 assert.ok(groups.length, `${id} must have resident routines`)
 for(const { routines } of groups) {
  const [homeX, homeZ] = routines[0].stops[0]
  updatePopulation(homeX, homeZ)
  const group = sites.population.districts.get(id).groups.find(group => group.routines === routines)
  assert.equal(group.members.length, routines.length)
  assertGrounded(group.members)
  assertPopulationBudget()
  for(let i = 0; i < 80; i++)
   sites.population.update(position, 1 / 20)
  const members = [...group.members]
  move(9000, 9000)
  assert.ok(members.every(({ model }) => !model.parent))
  assert.equal(sites.population.districts.size, 0)
 }
}
console.log('PASS: all eight districts spawn and unload residents at each planned stop within the population budget')

game.resources.serviceVehicle = await loadGeometry('static/vehicle/oldSchool.glb')
const noMotion = { x: 0, z: 0 }
const getPhysical = game.physics.getPhysical
game.physics.getPhysical = spec => {
 const physical = getPhysical(spec)
 if(spec.type === 'kinematicPositionBased')
  physical.body = { setNextKinematicTranslation() {}, setNextKinematicRotation() {} }
 return physical
}
for(const [id, route] of Object.entries(SERVICE_ROUTES)) {
 const definition = DESTINATIONS.find(site => site.id === id)
 move(definition.x, definition.z)
 const [site, cart] = [...sites.traffic.sites].find(([site]) => site.definition === definition)
 const curve = serviceCurve(route)
 for(let i = 0; i < 240; i++) {
  const { x, z } = curve.getPointAt(i / 240)
  const where = `${id} service route at [${x.toFixed(2)}, ${z.toFixed(2)}]`
  assert.ok(terrain.triangleHeightAt(x, z) > game.water.surfaceElevation + 0.12, `${where} is wet`)
  assert.ok((nearestRoad(x, z, true)?.distance ?? Infinity) > 8, `${where} enters a highway`)
  assert.ok(southFieldBedDistance(x, z) > 1, `${where} enters a crop bed`)
  for(const { routines } of sites.population.districts.get(id).groups.filter(group => group.routines)) {
   for(const { stops } of routines) {
    for(let n = 1; n < stops.length; n++) {
     const [ax, az] = stops[n - 1]
     const [bx, bz] = stops[n]
     const dx = bx - ax, dz = bz - az
     const along = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
     assert.ok(Math.hypot(x - ax - along * dx, z - az - along * dz) > 1.55, `${where} crosses a resident route near [${ax}, ${az}]`)
    }
   }
  }
  for(const collider of site.solids) {
   if(collider.shape !== 'cuboid' || collider.category === 'floor') continue
   const offset = new THREE.Vector3(x - definition.x - collider.position.x, 0, z - definition.z - collider.position.z)
   if(collider.quaternion) offset.applyQuaternion(collider.quaternion.clone().invert())
   const dx = Math.max(0, Math.abs(offset.x) - collider.parameters[0])
   const dz = Math.max(0, Math.abs(offset.z) - collider.parameters[2])
   assert.ok(Math.hypot(dx, dz) > 0.85, `${where} clips scenery at [${collider.position.x + definition.x}, ${collider.position.z + definition.z}]`)
  }
 }
 const [x, z] = route.points[0]
 const watching = new THREE.Vector3(x - 17, terrain.triangleHeightAt(x, z), z + 10)
 sites.traffic.update(watching, noMotion, 0.05)
 const home = cart.model.position.clone()
 const oldBody = cart.physical
 let most = 0
 let completedLap = false
 for(let i = 0; i < 1800; i++) {
  const station = cart.station
  sites.traffic.update(watching, noMotion, 0.05)
  most = Math.max(most, cart.speed)
  if(cart.station < station) { completedLap = true; break }
 }
 assert.ok(completedLap && most > 3 && cart.pause > 0, 'Service vehicles must finish a loop and stop in the turnaround bay')
 assert.ok(cart.model.position.distanceTo(home) < 0.03)
 const direction = cart.curve.getTangentAt(0)
 const crossing = new THREE.Vector3(-direction.z, 0, direction.x)
 for(const side of [-1, 1]) {
  const intersection = cart.model.position.clone().addScaledVector(crossing, side * 4)
  const crossingVelocity = crossing.clone().multiplyScalar(-side * 8)
  assert.ok(sites.traffic.mustYield(cart, [{ position: intersection, velocity: crossingVelocity }]), 'Yield to a crossing vehicle from either side')
 }
 const blocker = cart.model.position.clone().addScaledVector(direction, 2.2)
 sites.traffic.update(blocker, noMotion, 0.05)
 assert.ok(cart.yielding && cart.speed === 0, 'Give a stopped car room')
 move(9000, 9000)
 assert.ok(!cart.model && !bodies.has(oldBody) && sites.traffic.sites.size === 0)
 move(definition.x, definition.z)
 sites.traffic.update(watching, noMotion, 0.05)
 const restored = [...sites.traffic.sites.values()].find(car => car.site.definition === definition)
 assert.ok(restored.model.position.distanceTo(home) < 0.03 && restored.station === 0)
 move(9000, 9000)
}
console.log('PASS: service vehicles drive full loops, yield both ways, park, and restore on return')

for(const definition of DESTINATIONS){
 move(definition.x + definition.radius - 4,definition.z,500 / 3.6)
 const oldSite = [...sites.loadedSites].find(site=>site.definition===definition)
 assert.ok(oldSite,`${definition.name} must load at its outer edge`)
 const shapes=oldSite.solids.map(solid=>[solid.shape,solid.position.x,solid.position.y,solid.position.z])
 move(9000,9000)
 assert.equal(sites.loadedSites.size,0)
 assert.equal(sites.population.districts.size,0)
 assert.equal(points.size,0)
 assert.equal(oldSite.group.parent,null)
 assert.ok(!bodies.has(oldSite.physical))
 move(definition.x,definition.z,12)
 const reloaded = [...sites.loadedSites].filter(site=>site.definition===definition)
 assert.equal(reloaded.length,1)
 assert.notEqual(reloaded[0],oldSite)
 assert.deepEqual(reloaded[0].solids.map(solid=>[solid.shape,solid.position.x,solid.position.y,solid.position.z]),shapes)
}
move(9000,9000)
assert.equal(sites.loadedSites.size,0)
assert.equal(roadGroups.size,terrain.chunks.size)
for(const { mesh } of terrain.chunks.values()) assert.ok(mesh.parent===game.scene)
for(const frontage of ROADSIDE_FRONTAGES)
 assert.ok(nearestRoad(frontage.x,frontage.z).distance>8,'Frontage must remain beyond the road shoulder')
console.log('PASS: all streamed districts load at their edges, unload and restore exactly once on return')

for(const course of Object.values(STUNT_COURSES)) {
 const elevation = station => terrain.triangleHeightAt(...stuntPoint(course.site, station))
 assert.ok(elevation(20 + (course.site.id === 'meadow-dirt' ? 12 : 0)) > elevation(43) + 1.18, 'The launch crest must rise above the landing')
 for(let station = 1; station < course.profile.at(-1)[0] - 4; station++) {
  assert.ok(Math.abs(elevation(station) - elevation(station - 1)) < 0.75, 'The jump line must stay continuous')
 }
}
for(const pad of SPEED_PADS) {
 move(pad.x, pad.z)
 assert.equal(scenery.speedPads.loaded.size, 1)
 const [loaded] = scenery.speedPads.loaded
 const at = (along, across, height) => ({ x: pad.x + pad.tx * along - pad.tz * across,
  y: loaded.y + height, z: pad.z + pad.tz * along + pad.tx * across })
 const previous = at(-3, 0, 0.85)
 const current = at(3, 0, 0.85)
 for(let distance = 10; distance <= 200; distance += 10) {
  const { x, z } = at(distance, 0, 0.85)
  const runout = nearestRoad(x, z, true)
  assert.ok(runout.road === pad.road && runout.distance < 4, 'A boost pad needs a clear highway runout')
 }
 assert.ok(crossesSpeedPad(loaded, previous, current), 'A fast crossing must hit the pad once')
 assert.ok(!crossesSpeedPad(loaded, current, previous), 'Inbound travel cannot fire the outbound pad')
 assert.ok(!crossesSpeedPad(loaded, at(-3, 3, 0.85), at(3, 3, 0.85)))
 assert.ok(!crossesSpeedPad(loaded, at(-3, 0, 4), at(3, 0, 4)))
 const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-pad.tz, pad.tx))
 let result
 const body = { translation: () => current, linvel: () => ({ x: pad.tx * 10, y: 0, z: pad.tz * 10 }),
  rotation: () => rotation, angvel: () => ({ x: 0, z: 0 }), isEnabled: () => true,
  setRotation(){}, setAngvel(){}, setLinvel(value){ result = value } }
 const vehicle = { chassis: { physical: { body } }, controller: { wheelIsInContact: () => true } }
 game.player.braking = 1
 scenery.speedPads.launch(vehicle, previous)
 assert.equal(result, undefined, 'Braking opts out of the launch')
 game.player.braking = 0
 vehicle.controller.wheelIsInContact = () => false
 scenery.speedPads.launch(vehicle, previous)
 assert.equal(result, undefined, 'An airborne pass does not launch')
 vehicle.controller.wheelIsInContact = () => true
 scenery.speedPads.launch(vehicle, previous)
 assert.ok(Math.abs(Math.hypot(result.x, result.z) * 3.6 - 500) < 1e-8)
 assert.ok(Math.abs(result.x * pad.tz - result.z * pad.tx) < 1e-8)
 move(9000, 9000)
 assert.equal(scenery.speedPads.loaded.size, 0)
}
console.log('PASS: both dirt courses, aerial gates, two-stage physical barriers, retry and respawn, and both directional 500 km/h pads')

for(const gateway of GATEWAYS) {
 const { x, z, tx, tz, id, road, distance } = gateway
 assert.equal(distance, 2000)
 assert.equal(DRIVING_ROUTES[id].legs[0].to, distance)
 assert.equal(gatewayAt(x, z), gateway)
 for(let along = -29; along <= 5; along += 2)
  for(const across of [-9, -5, 0, 5, 9]) {
   const px = x + tx * along - tz * across, pz = z + tz * along + tx * across
   assert.ok(gatewaySurfaceDistance(px, pz) < 0, 'The apron must include both turning bays')
   assert.ok(terrain.triangleHeightAt(px, pz) > 0.1)
  }
 move(x, z)
 const loaded = scenery.gateways.loaded.get(id)
 assert.ok(loaded && bodies.has(loaded.physical))
 const gate = loaded.physical.colliders
 assert.equal(gate.length, 5, 'The central opening has only side pillars and the far rail')
 assert.ok(gate.slice(0, 4).every(solid => Math.abs(solid.position.z * tx - solid.position.x * tz) > 8))
 const { x: px, z: pz, tx: dx, tz: dz } = pointAlongRoad(road, 1950)
 let input = { x: dx * 139, y: 1, z: dz * 139 }
 const body = { isEnabled: () => true, translation: () => ({ x: px, z: pz }), linvel: () => input,
  setLinvel: value => { input = value } }
 scenery.gateways.limitApproach(body)
 assert.ok(Math.abs(Math.hypot(input.x, input.z) - gatewaySpeedLimit(1950)) < 0.001)
 assert.equal(input.y, 1)
 input = { x: -dx * 139, y: 1, z: -dz * 139 }
 scenery.gateways.limitApproach(body)
 assert.ok(Math.abs(Math.hypot(input.x, input.z) - 139) < 0.001, 'Inbound craft can accelerate away')
 move(9000, 9000)
 assert.equal(scenery.gateways.loaded.size, 0)
 assert.ok(!bodies.has(loaded.physical), 'Gateway collision is removed on unload')
 move(x, z)
 assert.equal(scenery.gateways.loaded.size, 1)
 assert.notEqual(scenery.gateways.loaded.get(id), loaded)
 move(9000, 9000)
}
console.log('PASS: four 2 km gates, drive-in clearance, turnout grading, directional braking and streamed cleanup')

const connectors = ['east-north', 'north-west', 'west-south', 'south-east']
for(const road of [...HIGHWAYS, ...SIDE_ROADS.filter(road => connectors.includes(road.id))]) {
 for(let station = road.highway ? 135 : 18; station < road.length - 9; station += 154) {
  const { x, z, tx, tz } = pointAlongRoad(road, station)
  position.set(x, terrain.triangleHeightAt(x, z) + 1.2, z)
  camera.copy(position)
  velocity.set(tx, 0, tz).multiplyScalar(road.highway ? 500 / 3.6 : 22)
  terrain.update()
  const cx = Math.floor(x / 48), cz = Math.floor(z / 48)
  const ahead = position.clone().addScaledVector(velocity, 0.35)
  const current = terrain.chunks.get(`${cx}:${cz}`)
  assert.ok(current && terrain.chunks.has(`${Math.floor(ahead.x / 48)}:${Math.floor(ahead.z / 48)}`),
   `${road.id} should have collision at and ahead of station ${station}`)
  assert.ok(terrain.chunks.size <= 36, 'Driving windows must stay bounded')
  const vertices = chunk => chunk.mesh.geometry.getAttribute('position')
  const left = vertices(current)
  assert.equal(current.physical.colliders[0].parameters[0], left.array)
  const stride = Math.sqrt(left.count)
  const east = terrain.chunks.get(`${cx + 1}:${cz}`)
  const south = terrain.chunks.get(`${cx}:${cz + 1}`)
  if(east) {
   const next = vertices(east)
   for(let row = 0; row < stride; row++)
    assert.equal(left.getY(row * stride + stride - 1), next.getY(row * stride))
  }
  if(south) {
   const next = vertices(south)
   for(let column = 0; column < stride; column++)
    assert.equal(left.getY((stride - 1) * stride + column), next.getY(column))
  }
 }
}
move(9000, 9000)
assert.equal(sites.loadedSites.size, 0)
assert.equal(scenery.gateways.loaded.size, 0)
console.log('PASS: cruise and boost preload, visible terrain and collision seams, and bounded chunks across all connecting corridors')

const { PhysicsVehicle } = await moduleFrom('sources/Game/Physics/PhysicsVehicle.js', {
 "import { Game } from '../Game.js'": ''
})
const testBody = {
 linvel: () => ({ x: -3, y: 8, z: 5 }), angvel: () => ({ x: 4, y: 5, z: -6 }),
 setLinvel(v) { this.velocity = v }, setAngvel(v) { this.spin = v }
}
const incoming = new THREE.Vector3(30, 0, -10)
PhysicsVehicle.prototype.steadyTreeImpact.call({ chassis: { physical: { body: testBody } } }, incoming)
assert.ok(Math.abs(testBody.velocity.x - 28.8) < .001)
assert.ok(Math.abs(testBody.velocity.z + 9.6) < .001)
assert.ok(testBody.velocity.y < .5 && Math.abs(testBody.spin.y) < 1)
const { ActorImpacts } = await import('../sources/Game/World/ActorImpacts.js')
const contacts = new ActorImpacts(new THREE.Scene())
const member = { model: new THREE.Group() }
contacts.track(member, 'visitor')
let hits = 0
function contact(x, y = .68) {
 contacts.begin(new THREE.Vector3(x, y, 0), .05)
 contacts.update(member, .05, () => 0, () => hits++)
}
contact(-6, 6)
contact(1, 6)
assert.equal(hits, 0)
contacts.reset()
contact(-3)
contact(3)
assert.equal(hits, 1)
assert.ok(member.hit && contacts.particles.length)
for(let i = 0; i < 100; i++) contact(3)
assert.equal(hits, 1)
assert.equal(member.hit, null)
assert.equal(contacts.particles.length, 0)
assert.ok(member.dead && member.model.position.x > 0)
const restored = { model: new THREE.Group() }
contacts.track(restored, 'visitor')
assert.ok(restored.dead)
assert.deepEqual(restored.model.position, member.model.position)
contacts.reset()
const slow = { model: new THREE.Group() }
contacts.track(slow, 'grower')
contacts.begin(new THREE.Vector3(-1.5, .6, 0), .05)
contacts.begin(new THREE.Vector3(-1.2, .6, 0), .05)
assert.ok(contacts.update(slow, .05, () => 0, () => hits++))
// Even a slow hit must survive a reset or chunk eviction during the fall.
const reloaded = { model: new THREE.Group() }
contacts.track(reloaded, 'grower')
assert.ok(reloaded.dead)
contacts.reset()
for(let i = 0; i < 100; i++) contacts.update(slow, .05, () => 0, () => hits++)
assert.ok(slow.dead && !slow.hit)
assert.deepEqual(slow.model.position, reloaded.model.position)
assert.ok(slow.model.position.x > 0)
assert.ok(slow.model.quaternion.angleTo(reloaded.model.quaternion) < 1e-6)
assert.ok(Math.abs(new THREE.Vector3(0, 1, 0).applyQuaternion(slow.model.quaternion).y) < 1e-6)
assert.equal(hits, 2)
for(const [z, expected] of [[1.31, true], [1.41, false]]) {
    const visitor = { model: new THREE.Group() }
    contacts.track(visitor, 'edge-' + z)
    contacts.reset()
    contacts.begin(new THREE.Vector3(-.2, .6, z), .05)
    contacts.begin(new THREE.Vector3(.2, .6, z), .05)
    for(let i = 0; i < 100; i++) contacts.update(visitor, .05, () => 0, () => hits++)
    assert.equal(Boolean(visitor.dead), expected)
}
assert.equal(hits, 3)
console.log('PASS: swept contacts, missed and airborne passes, persistent slow and glancing hits, particle expiry')

const { SPECIES, WILDLIFE_TYPES } = await import('../sources/Game/World/WildlifeModels.js')
const { FrontierPopulation } = await import('../sources/Game/World/FrontierPopulation.js')
assert.equal(WILDLIFE_TYPES.length, 15)
const roaming = new FrontierPopulation({}, mat, game)
const encountered = new Set()
game.world.floor = { streamedTerrain: terrain }
for(const highway of HIGHWAYS) {
    for(let d = 150; d < 1980; d += 54) {
        const { x, z } = pointAlongRoad(highway, d)
        position.set(x, terrain.triangleHeightAt(x, z) + .68, z)
        camera.copy(position)
        roaming.update(position, 1 / 60)
        const groups = [...roaming.encounters.values()]
        assert.ok(groups.length <= 49)
        assert.ok(groups.reduce((count, g) => count + g.members.length, 0) <= 24)
        for(const group of groups) {
            if(!group.kind || !group.members.length) continue
            encountered.add(group.kind)
            const [a, b] = group.members
            assert.equal(a.model.name, group.kind)
            assert.equal(a.model.children[0].geometry, b.model.children[0].geometry)
            assert.ok(a.model.position.toArray().every(Number.isFinite))
        }
    }
}
assert.deepEqual(encountered, new Set(WILDLIFE_TYPES))
for(const x of [-384, 0, 384, -384]) {
    assert.equal(terrain.gridSample(x, 6), terrain.heightAt(x, 6))
}
function impactTravel(kind) {
    const scene = new THREE.Scene()
    const field = new ActorImpacts(scene)
    const actor = { model: new THREE.Group(), species: SPECIES[kind], radius: 1 }
    field.track(actor, kind)
    field.begin(new THREE.Vector3(-1, .6, 0), .05)
    field.begin(new THREE.Vector3(.5, .6, 0), .05)
    field.update(actor, .05, () => 0, () => {})
    assert.ok(actor.hit)
    return actor.hit.frames.at(-1).x
}
assert.ok(impactTravel('rabbit') > impactTravel('cow'))
console.log('PASS: all 15 roaming species, shared geometry, bounded population, mass response and terrain cache wrapping')
