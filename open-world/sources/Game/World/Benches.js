import { Game } from '../Game.js'
import { InstancedGroup } from '../InstancedGroup.js'

export class Benches
{
    constructor()
    {
        this.game = Game.getInstance()
        const [base, references] = InstancedGroup.getBaseAndReferencesFromInstances(this.game.resources.benchesModel.scene.children)
        base.castShadow = true
        base.receiveShadow = true
        base.frustumCulled = true

        // Strip the collider helpers from the shared visual model.
        this.game.objects.getFromModel(base, {}, {})
        this.game.materials.updateObject(base)
        this.instancedGroup = new InstancedGroup(references, base)
        for(const reference of references)
        {
            const originalY = reference.position.y
            this.game.world.breakableScenery.add('bench', reference.position, reference.quaternion, reference.scale.x, visible => {
                reference.position.y = visible ? originalY : -10000
                reference.needsUpdate = true
            })
        }
    }
}
