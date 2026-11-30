import { AppDataManager } from "../files/AppDataManager.js";
import { StageAgent } from "../llm/agent-document.js";
import { ToolRegistry } from "../llm/tools/index.js";

export class AgentService {
	private adm: AppDataManager;

	constructor(adm: AppDataManager) {
		this.adm = adm;
	}
	async createAgent(wid: string, cid: string, agent: StageAgent, targetName?: string) {
		return this.adm.category(wid, cid).saveAgent(agent, targetName);
	}
	async loadAgent(wid: string, cid: string, name: string, registry?: ToolRegistry) {
		return this.adm.category(wid, cid).loadAgent(name, registry);
	}
	async updateAgent(wid: string, cid: string, agent: StageAgent, targetName?: string) {
		return this.adm.category(wid, cid).saveAgent(agent, targetName);
	}
	async removeAgent(wid: string, cid: string, name: string) {
		return this.adm.category(wid, cid).removeAgent(name);
	}
	async listAgents(wid: string, cid: string) {
		return this.adm.category(wid, cid).listAgents();
	}
}