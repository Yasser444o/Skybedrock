import { world, system, ItemStack } from "@minecraft/server";
import biome_cleaner from "./world/biome_cleaner";
import monster_spawners from "./blocks/monster_spawners";
import redstone_ore from "./blocks/redstone_ore";
import nether_gravel from "./blocks/nether_gravel";
import { amethyst_formation, chunks as geode_chunks } from "./world/amethyst_geodes.js"
import debug_stick from "./items/debug_stick";
import creative_tool from "./items/creative_tool";
import guidebook from "./items/guidebook";
import update_item from "./items/update_item.js";
import maps from "./world/maps.js";
import { commands, enums as command_enums } from "./world/commands.js";
import daily_trader from "./world/daily_trader.js";
import { startup as startup_ice_crystals } from "./blocks/ice_crystals.js";

// Register all the custom componenets
system.beforeEvents.startup.subscribe(({ blockComponentRegistry, itemComponentRegistry, customCommandRegistry }) => {
    blockComponentRegistry.registerCustomComponent('skybedrock:biome_cleaner', biome_cleaner)
	blockComponentRegistry.registerCustomComponent('skybedrock:monster_spawner', monster_spawners)
	blockComponentRegistry.registerCustomComponent('skybedrock:redstone_ore', redstone_ore)
	blockComponentRegistry.registerCustomComponent('skybedrock:nether_gravel', nether_gravel)
	blockComponentRegistry.registerCustomComponent('skybedrock:amethyst_formation', amethyst_formation)
	itemComponentRegistry.registerCustomComponent('skybedrock:guidebook', guidebook)
	itemComponentRegistry.registerCustomComponent('skybedrock:maps', maps)
	itemComponentRegistry.registerCustomComponent('skybedrock:debug_stick', debug_stick)
	itemComponentRegistry.registerCustomComponent('skybedrock:creative_tool', creative_tool)
	itemComponentRegistry.registerCustomComponent('skybedrock:update_me', update_item)

	command_enums.forEach(([name, value]) => customCommandRegistry.registerEnum(name, value))
	commands.forEach(metadata => {
		const command = metadata.command
		delete metadata.command
		customCommandRegistry.registerCommand(metadata, command)
	})
})


// a cache for all vanilla dimensions
export const dimensions = new Map()
world.afterEvents.worldLoad.subscribe(() => {
	dimensions.set('overworld', world.getDimension('overworld'))
	dimensions.set('nether', world.getDimension('nether'))
	dimensions.set('the_end', world.getDimension('the_end'))
})

export let overworld, nether, the_end

// This method extracts item stacks from structures containing a custom entity and stores them in memory
export const stored_items = {}
;(() => { // this wrapping is to create a private scope
	const wait_for_player = system.runInterval(() => { // keep running this until a player is loaded
		const first_player = world.getAllPlayers()[0]
		if (!first_player) return
		const {location, dimension} = first_player
		for (const storage of ['dragon_heads', 'sky_treasure', 'rewards']) {
			// load the storage entity structure
			world.structureManager.place(
				"stored_items/" + storage, dimension,
				{...location, y: dimension.heightRange.max - 2},
				{includeBlocks: false}
			)
			// get the entity in the next tick
			system.run(()=> { //delay it to the next tick
				const entity = dimension.getEntities({type: "skybedrock:item_storage", tags: [storage]})[0]
				const container = entity.getComponent("inventory").container
				stored_items[storage] = [] // load each item of the storage to the array
				for (let i = 0; i < container.size; i++) {
					const item = container.getItem(i)
					if (!item) break
					stored_items[storage].push(item)
				}
				entity.remove() // remove the storage entity
			})
		}
		system.clearRun(wait_for_player) // stop this run once a player is found
	})
})()

world.afterEvents.worldLoad.subscribe(() => {
	overworld = world.getDimension('overworld')
	nether = world.getDimension('nether')
	the_end = world.getDimension('the_end')
	JSON.parse(world.getDynamicProperty('geode_chunks') ?? '[]').forEach(hash => geode_chunks.add(hash))
	startup_ice_crystals()
	daily_trader(world.getDynamicProperty('daily_trader'))
})

world.afterEvents.playerSpawn.subscribe(({player, initialSpawn}) => {
	if (!initialSpawn) return // when a player logs in
	// this scoreboard won't be loaded if this addon was added to another world
	if (!world.scoreboard.getObjective('Timer')) {
		player.sendMessage(`§cYou are not playing Skybedrock or your map is outdated.`)
		return
	}
	
	if (!player.getDynamicProperty("got_book")) { 
		player.setDynamicProperty("got_book", true)
		const {container} = player.getComponent("inventory")
		const guidebook = new ItemStack("skybedrock:guidebook")
		guidebook.setLore(["§r§7By Yasser444", "§r§7Original"])
		if (!container.getItem(8)) container.setItem(8, guidebook)
		else container.addItem(guidebook)
	}
})
