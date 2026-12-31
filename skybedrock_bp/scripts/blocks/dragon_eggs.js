import { world } from "@minecraft/server"

const dragon_egg_spot = {x: 0, y: 67, z: 0}
const netherite_spots = [
	{x: 0, y: 64, z: 3},
	{x: 0, y: 64, z: -3},
	{x: 3, y: 64, z: 0},
	{x: -3, y: 64, z: 0},
]

world.afterEvents.playerPlaceBlock.subscribe(({block, dimension, player}) => {
	if (!world.getDynamicProperty("dragon_eggs")) return // dragon_eggs setting is enabled
	if (dimension.id != "minecraft:the_end") return // in the end
	if (!dimension.isChunkLoaded(dragon_egg_spot)) return // the end fountain is loaded
	if (block.typeId != "minecraft:netherite_block") return // placing netherite
	if (block.below().typeId != "minecraft:bedrock") return // on bedrock
	if (dimension.getEntities({type: "minecraft:ender_dragon"}).length) return // ender dragon is dead
	
	const dragon_egg = dimension.getBlock(dragon_egg_spot)
	if (!dragon_egg.isAir) return // the dragon egg spot is empty

	const netherite_blocks = netherite_spots.map(location => dimension.getBlock(location))
	for (const block of netherite_blocks) if (block.typeId != "minecraft:netherite_block") return // 4 netherite blocks are placed

	for (const block of netherite_blocks) block.setType("minecraft:air") // consume the netherite
	dragon_egg.setType("minecraft:dragon_egg") // summon the dragon egg

	dimension.spawnParticle("minecraft:dragon_death_explosion_emitter", dragon_egg_spot) // spawn particles
	player.camera.addShake({ type: 'Positional', intensity: 0.5, duration: 1.5}) // shake the camera
	dimension.playSound('mob.enderdragon.growl', dragon_egg_spot) // play a sound effect
})