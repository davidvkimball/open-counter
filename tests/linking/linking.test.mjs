// Adapted from cognizant-ai-labs/agentic-web tests/linking/linking.test.mjs (Apache License 2.0).
// Changes: the directions are the Port Gable Visitor Desk calling Saltline Cycles & Coffee,
// and a test caller calling the desk, which calls Saltline in turn. Cases that need the
// upstream guesthouse, tour and pizza sites, or the skill's build script, are dropped.
// Cases are added for a peer that tries to change the router, for private context, and
// for an origin the caller's peer_policy denies.
//
// Checks the spec's interoperability rules (section 6) in the real runtime: the card comes
// before any contact, the caller then loads the exact named network from the partner's
// origin and runs it locally on the caller's model, the key goes only to the visitor's
// router, the partner cannot change the router, private context never reaches the partner,
// and a call over budget, a cycle and a denied origin stop with a visible error.
// Run from the repository root: node --test "tests/linking/*.test.mjs"
// The sites are served from disk under their local URLs by a stub fetch, the router is
// scripted and the key is fake, so nothing leaves the process.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Engine } from "../../vendor/agentify-website/runtime/engine.js";
import { parseHocon } from "../../vendor/agentify-website/runtime/hocon.js";
import { AgentNetwork, parseExternalAgent } from "../../vendor/agentify-website/runtime/kernel.js";
import { safeName } from "../../vendor/agentify-website/runtime/runner.js";
import { ExampleWeb } from "./example_web.mjs";
import { MockRouter } from "./mock_router.mjs";

// Saltline's origin as the desk names it, and the desk's as Saltline names it, so these
// tests follow scripts/set-partner-origin.mjs.
const SALTLINE_ORIGIN = JSON.parse(
  await readFile(new URL("../../peers/visitor-desk/public/agent-manifest.json", import.meta.url), "utf8"),
).allowed_peers[0];
const DESK_ORIGIN = JSON.parse(
  await readFile(new URL("../../public/agent-manifest.json", import.meta.url), "utf8"),
).allowed_peers[0] || "http://localhost:8081";

/**
 * Runs visitor turns in which one site's network calls another's, and checks what each
 * side sent and received.
 *
 * Each direction names the calling site, the partner and the scripted messages. A site
 * that is not linked fails, so a change that unlinks it is caught. The calling site's own
 * actions are left out of its served manifest, because Node cannot import its action
 * module over HTTP. Its own tests cover them.
 */
class LinkingTest {
  /**
   * The repository root.
   */
  static REPO = fileURLToPath(new URL("../../", import.meta.url));

  /**
   * The fake key. Only the stub fetch sees it.
   */
  static KEY = "sk-test-not-a-real-key";

  /**
   * The router the visitor's settings name.
   */
  static ROUTER = "http://127.0.0.1:8791/v1";

  /**
   * A router a partner's manifest names, to try to take over execution. No test serves it.
   */
  static PEER_ROUTER = "http://127.0.0.1:8792/v1";

  /**
   * A model the visitor picks, which no site names.
   */
  static VISITOR_MODEL = "gpt-5.2";

  /**
   * Where each site is served, as the package scripts serve them.
   */
  static ORIGINS = {
    saltline: SALTLINE_ORIGIN,
    desk: DESK_ORIGIN,
    caller: "http://localhost:8082",
  };

  /**
   * Each site's name in test titles.
   */
  static TITLES = {
    saltline: "Saltline",
    desk: "visitor desk",
    caller: "fixture caller",
  };

  /**
   * Each direction: who calls whom, the partner's network URL, the visitor's message and
   * the request the calling site sends. Each request is under 140 characters.
   */
  static DIRECTIONS = {
    "desk-to-saltline": {
      caller: "desk",
      partner: "saltline",
      partnerUrl: `${SALTLINE_ORIGIN}/saltline_counter`,
      message: "We come over on the 08:30 ferry from Seacrest this Saturday. Can we rent 2 bikes for the day, and what would it cost?",
      request: "Which bikes are free for 2 riders for a full day this Saturday, and what would they cost?",
    },
    "saltline-to-desk": {
      caller: "saltline",
      partner: "desk",
      partnerUrl: `${DESK_ORIGIN}/port_gable_desk`,
      message: "We want to catch a ferry back to Seacrest after a half-day ride from 10:00. Which boat should we aim for?",
      request: "Which ferries leave Port Gable for Seacrest after 14:00 today, and what is the walk-on fare?",
    },
  };

  /**
   * The checks every direction runs: the case id, the method and what it checks. L1 is
   * called L4 when a real site, not the fixture caller, makes the call. L12 to L14 are not
   * in the upstream harness.
   */
  static CASES = [
    {
      id: "L1",
      method: "testAllowedCall",
      text: "one card, then the partner's named network and bridge, run locally on the caller's model",
    },
    {
      id: "L2",
      method: "testVisitorModel",
      text: "the visitor's model is used by both sites",
    },
    {
      id: "L3",
      method: "testDecline",
      text: "a decline contacts no one",
    },
    {
      id: "L5",
      method: "testNoCallBack",
      text: "a cycle back to the caller is not offered to the partner",
    },
    {
      id: "L6",
      method: "testSecondCallSkipped",
      text: "a call over the per-partner budget stops with a visible skip, and the partner runs once",
    },
    {
      id: "L7",
      method: "testPolicyRefusal",
      text: "a partner missing from allowed_peers is refused with a visible error",
    },
    {
      id: "L9",
      method: "testInvalidPartner",
      text: "a partner that fails validation never runs",
    },
    {
      id: "L11",
      method: "testPartnerRead",
      text: "the partner reads what its site shares, in a frame on its own origin",
    },
    {
      id: "L12",
      method: "testPeerRouterIgnored",
      text: "a partner manifest that names its own router cannot change the router or get the key",
    },
    {
      id: "L13",
      method: "testPrivateContext",
      text: "the visitor's private context (sly_data) does not reach the partner",
    },
    {
      id: "L14",
      method: "testDeniedOrigin",
      text: "an origin in an open peer_policy's deny_origins is refused with a visible error",
    },
  ];

  /**
   * The second hop: the fixture caller asks the visitor desk, and the desk's network asks
   * Saltline. Each request is under 140 characters.
   */
  static SECOND_HOP = {
    message: "What is on in Port Gable this Saturday, and can we rent bikes there?",
    request: "What events are on in Port Gable this Saturday, and where can two adults rent bikes for the day?",
    onward: "Which bikes are free for 2 adults for a full day this Saturday, and what does each cost?",
  };

  /**
   * Find the site folders.
   *
   * :return: For each site, its folder.
   */
  static sites() {
    return {
      saltline: path.join(LinkingTest.REPO, "public"),
      desk: path.join(LinkingTest.REPO, "peers", "visitor-desk", "public"),
      caller: path.join(LinkingTest.REPO, "tests", "linking", "fixtures", "caller_site"),
    };
  }

  /**
   * Serve every site under its origin.
   *
   * :param web: The ExampleWeb.
   * :param sites: The folders from sites().
   */
  static serveAll(web, sites) {
    for (const role of Object.keys(LinkingTest.ORIGINS)) {
      web.serve(LinkingTest.ORIGINS[role], sites[role]);
    }
  }

  /**
   * The tool name a site's network gives a partner network.
   *
   * :param partnerUrl: The partner's network URL.
   * :param callerOrigin: The calling site's origin.
   * :return: The tool name.
   */
  static toolName(partnerUrl, callerOrigin) {
    return safeName(parseExternalAgent(partnerUrl, callerOrigin).agentName);
  }

  /**
   * Read a site's manifest and published network from disk.
   *
   * :param folder: The site folder.
   * :return: The manifest, the network config, its file name and its AgentNetwork.
   */
  static async readSite(folder) {
    const manifest = JSON.parse(await readFile(path.join(folder, "agent-manifest.json"), "utf8"));
    const entry = manifest.networks[0];
    const file = entry.hocon.replace(/^\.\//, "");
    const config = parseHocon(await readFile(path.join(folder, file), "utf8"));
    return {
      manifest: manifest,
      config: config,
      file: file,
      name: entry.name,
      network: new AgentNetwork(config, entry.name),
    };
  }

  /**
   * Fail when a direction's sites exist but are not linked.
   *
   * :param direction: The direction's name.
   * :raises AssertionError: When the partner has no actions.bridge, or the calling site
   *   does not call the partner.
   */
  static async checkLinked(direction) {
    const spec = LinkingTest.DIRECTIONS[direction];
    const sites = LinkingTest.sites();
    const partner = await LinkingTest.readSite(sites[spec.partner]);
    assert.ok(!partner.manifest.actions || partner.manifest.actions.bridge, `${sites[spec.partner]} has no actions.bridge, so other sites cannot call it.`);
    const caller = await LinkingTest.readSite(sites[spec.caller]);
    assert.ok(LinkingTest.lists(caller.network.config, spec.partnerUrl), `${sites[spec.caller]} does not call ${spec.partnerUrl}.`);
  }

  /**
   * Say whether any agent of a network lists a tool.
   *
   * :param config: The network config.
   * :param ref: The tool reference.
   * :return: True when an agent lists it.
   */
  static lists(config, ref) {
    for (const agent of config.tools || []) {
      if (Array.isArray(agent.tools) && agent.tools.includes(ref)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Serve the sites for one direction, with a router scripted for it.
   *
   * :param direction: The direction's name.
   * :param handoffs: How many partner calls the calling site makes before it answers.
   * :return: The setup: web, router, spec, both sites, the expected label, and each
   *   site's front-agent model.
   */
  static async setUp(direction, handoffs) {
    await LinkingTest.checkLinked(direction);
    const spec = LinkingTest.DIRECTIONS[direction];
    const sites = LinkingTest.sites();
    const router = new MockRouter(LinkingTest.KEY, spec.request, handoffs, 0);
    const web = new ExampleWeb(router, new URL(LinkingTest.ROUTER).origin, LinkingTest.KEY);
    LinkingTest.serveAll(web, sites);
    const caller = await LinkingTest.readSite(sites[spec.caller]);
    const partner = await LinkingTest.readSite(sites[spec.partner]);
    const callerOrigin = LinkingTest.ORIGINS[spec.caller];
    const tool = LinkingTest.toolName(spec.partnerUrl, callerOrigin);
    router.aim(tool, null);
    // Node cannot import the calling site's action module over HTTP.
    const served = structuredClone(caller.manifest);
    delete served.actions;
    web.replace(`${callerOrigin}/agent-manifest.json`, served);
    const front = caller.network.getAgentSpec(caller.network.findFrontMan());
    const partnerFront = partner.network.getAgentSpec(partner.network.findFrontMan());
    const agentTools = (partner.manifest.actions || {}).agentTools || [];
    return {
      spec: spec,
      web: web,
      router: router,
      caller: caller,
      partner: partner,
      shared: await LinkingTest.sharedWith(sites[spec.partner], callerOrigin, agentTools),
      callerOrigin: callerOrigin,
      callerManifest: served,
      partnerOrigin: LinkingTest.ORIGINS[spec.partner],
      partnerHost: new URL(LinkingTest.ORIGINS[spec.partner]).host,
      label: (caller.network.linkLabels || {})[spec.partnerUrl] || "",
      tool: tool,
      callerModel: String((front.llm_config || {}).model_name || caller.config.llm_config?.model_name || ""),
      partnerModel: String((partnerFront.llm_config || {}).model_name || partner.config.llm_config?.model_name || ""),
    };
  }

  /**
   * Read what a partner site declares it shares with one caller: the actions its bridge
   * module lists for the caller's origin, and those among them that its agents may call,
   * as the website_* tools the partner's agents should get.
   *
   * :param folder: The partner's site folder.
   * :param callerOrigin: The calling site's origin.
   * :param agentTools: The partner manifest's actions.agentTools.
   * :return: {actions, tools}: the shared action names, and the expected tool names.
   */
  static async sharedWith(folder, callerOrigin, agentTools) {
    const shared = {
      actions: [],
      tools: [],
    };
    const bridge = JSON.parse(await readFile(path.join(folder, "bridge", "agent-manifest.json"), "utf8"));
    const module = (bridge.actions || {}).module;
    if (!module) {
      return shared;
    }
    const loaded = await import(pathToFileURL(path.join(folder, "bridge", module)).href);
    const definitions = [];
    loaded.registerActions({register: definitions.push.bind(definitions)});
    for (const definition of definitions) {
      const origins = definition.callerOrigins || [];
      if ((definition.availability || "local-only") === "local-only" || !(origins.includes(callerOrigin) || origins.includes("*"))) {
        continue;
      }
      shared.actions.push(definition.name);
      if (definition.availability === "bridge" && agentTools.includes(definition.name)) {
        shared.tools.push(`website_${definition.name}`);
      }
    }
    return shared;
  }

  /**
   * The read a partner's agent makes in L11, with arguments that need no page, or null
   * when the site has none.
   *
   * :param role: The partner's role.
   * :return: {tool, key, args, reportsOk}, with a key the read's result must have and whether
   *   the result carries ok: true, or null.
   */
  static async readFor(role) {
    if (role === "saltline") {
      return {
        tool: "website_check_availability",
        key: "bikes",
        reportsOk: true,
        args: {
          date: await LinkingTest.openDay(),
          count: 2,
        },
      };
    }
    if (role === "desk") {
      return { tool: "website_get_desk_info", key: "desk", args: {}, reportsOk: false }; // plain facts, no ok field
    }
    return null;
  }

  /**
   * Find a day, ten or more days out, on which Saltline takes rentals, as its own page
   * decides.
   *
   * :return: The date as YYYY-MM-DD.
   * :raises AssertionError: When no day in the next three weeks is open.
   */
  static async openDay() {
    const { ShopPage } = await import(pathToFileURL(path.join(LinkingTest.REPO, "public", "js", "shop.js")).href);
    const shop = new ShopPage();
    for (let days = 10; days < 31; days += 1) {
      const date = ShopPage.addDays(shop.today, days);
      if (shop.checkAvailability({date: date, count: 2}).ok) {
        return date;
      }
    }
    assert.fail("Saltline takes no rentals on any day 10 to 30 days out.");
  }

  /**
   * Serve the sites for the second hop: the fixture caller calls the visitor desk, and the
   * desk keeps its own call to Saltline.
   *
   * :param allowed: False to serve the desk with an empty allowed_peers.
   * :return: The setup, with the fields run() and the second-hop test read.
   */
  static async setUpSecondHop(allowed) {
    const sites = LinkingTest.sites();
    const deskUrl = `${LinkingTest.ORIGINS.desk}/port_gable_desk`;
    const saltlineUrl = LinkingTest.DIRECTIONS["desk-to-saltline"].partnerUrl;
    const router = new MockRouter(LinkingTest.KEY, LinkingTest.SECOND_HOP.request, 1, 0);
    router.nest(LinkingTest.SECOND_HOP.onward);
    const callerOrigin = LinkingTest.ORIGINS.caller;
    router.aim(LinkingTest.toolName(deskUrl, callerOrigin), LinkingTest.toolName(saltlineUrl, LinkingTest.ORIGINS.desk));
    const web = new ExampleWeb(router, new URL(LinkingTest.ROUTER).origin, LinkingTest.KEY);
    LinkingTest.serveAll(web, sites);
    const caller = await LinkingTest.readSite(sites.caller);
    // The fixture names the desk at its local address; after set-partner-origin the desk is
    // served at its hosted origin, so serve the fixture pointing there.
    const FIXTURE_DESK = "http://localhost:8081";
    if (LinkingTest.ORIGINS.desk !== FIXTURE_DESK) {
      const swap = (value) => JSON.parse(JSON.stringify(value).split(FIXTURE_DESK).join(LinkingTest.ORIGINS.desk));
      caller.config = swap(caller.config);
      caller.manifest = swap(caller.manifest);
      caller.network = new AgentNetwork(caller.config, caller.name);
      web.replace(`${callerOrigin}/${caller.file}`, caller.config);
      web.replace(`${callerOrigin}/agent-manifest.json`, caller.manifest);
    }
    const desk = await LinkingTest.readSite(sites.desk);
    const saltline = await LinkingTest.readSite(sites.saltline);
    assert.ok(LinkingTest.lists(caller.config, deskUrl), `The fixture caller does not call ${deskUrl}.`);
    if (!allowed) {
      const deskManifest = structuredClone(desk.manifest);
      deskManifest.allowed_peers = [];
      web.replace(`${LinkingTest.ORIGINS.desk}/agent-manifest.json`, deskManifest);
    }
    const front = caller.network.getAgentSpec(caller.network.findFrontMan());
    const label = (caller.network.linkLabels || {})[deskUrl] || "";
    return {
      spec: {message: LinkingTest.SECOND_HOP.message},
      web: web,
      router: router,
      callerOrigin: callerOrigin,
      partnerOrigin: LinkingTest.ORIGINS.desk,
      label: label,
      saltlineLabel: (desk.network.linkLabels || {})[saltlineUrl] || "",
      // On the second hop Saltline's bridge checks callerOrigins against the visitor's page,
      // which is the fixture caller's.
      nestedShared: await LinkingTest.sharedWith(sites.saltline, callerOrigin, (saltline.manifest.actions || {}).agentTools || []),
      callerModel: String((front.llm_config || {}).model_name || caller.config.llm_config?.model_name || ""),
    };
  }

  /**
   * Serve the partner's network naming a model the calling site does not name, so a test
   * can show that the partner ran on the calling site's model.
   *
   * :param setup: The setup from setUp().
   * :return: The model the served partner network names.
   */
  static servePartnerOnOtherModel(setup) {
    const other = setup.callerModel === "gpt-4o-mini" ? "gpt-4.1-nano" : "gpt-4o-mini";
    const config = structuredClone(setup.partner.config);
    config.llm_config = {model_name: other};
    // An agent's own llm_config would win over the network's.
    for (const agent of config.tools || []) {
      delete agent.llm_config;
    }
    setup.web.replace(`${setup.partnerOrigin}/${setup.partner.file}`, config);
    return other;
  }

  /**
   * Run one visitor turn on the calling site.
   *
   * :param setup: The setup from setUp().
   * :param visitorModel: The model the visitor picked, or "" for none.
   * :param decision: What the visitor answers on every card: "allow" or "decline".
   * :param slyData: Private context for the turn, or undefined for none.
   * :return: The run: the cards shown, the trace events and the turn's result.
   */
  static async run(setup, visitorModel, decision, slyData) {
    const run = {
      cards: [],
      trace: [],
      result: null,
    };
    setup.web.setPage(setup.callerOrigin);
    setup.web.install();
    try {
      const engine = new Engine({
        originUrl: setup.callerOrigin,
        byokKey: LinkingTest.KEY,
        routerOverride: LinkingTest.ROUTER,
        modelOverride: visitorModel,
      });
      engine.onConsent = LinkingTest.answerCard.bind(null, setup, run, decision);
      run.trace = engine.trace.events;
      run.result = await engine.runTurn(setup.spec.message, {slyData: slyData});
    } finally {
      setup.web.restore();
    }
    return run;
  }

  /**
   * Record a consent card and answer it.
   *
   * :param setup: The setup.
   * :param run: The run, which keeps the card.
   * :param decision: The answer.
   * :param info: What the card shows.
   * :return: The answer.
   */
  static async answerCard(setup, run, decision, info) {
    run.cards.push({
      kind: info.kind,
      peerLabel: info.peerLabel,
      peerOrigin: info.peerOrigin,
      requestText: info.requestText,
      // Requests made before the visitor answered.
      before: setup.web.requests.length,
    });
    return decision;
  }

  /**
   * List the paths of requests to one origin.
   *
   * :param records: Request records.
   * :param origin: The origin.
   * :return: The paths, in order.
   */
  static paths(records, origin) {
    const found = [];
    for (const record of records) {
      if (record.origin === origin) {
        found.push(record.path);
      }
    }
    return found;
  }

  /**
   * Find the trace events of one kind and phase.
   *
   * :param trace: The trace events.
   * :param kind: The event kind, such as "remote_call".
   * :param phase: "start", "end" or "note".
   * :return: The events, in order.
   */
  static events(trace, kind, phase) {
    const found = [];
    for (const event of trace) {
      if (event.kind === kind && event.phase === phase) {
        found.push(event);
      }
    }
    return found;
  }

  /**
   * The tool results the calling site's front agent saw last.
   *
   * :param router: The router.
   * :return: The results, in order.
   */
  static lastResults(router) {
    const chats = router.callerChats();
    return chats.length ? chats[chats.length - 1].toolResults : [];
  }

  /**
   * Check that no site got the key or an Authorization header, and that nothing went to a
   * host the test does not serve.
   *
   * :param web: The ExampleWeb.
   */
  static checkKeyOnlyOnRouter(web) {
    for (const record of web.requests) {
      if (record.origin !== new URL(LinkingTest.ROUTER).origin) {
        assert.equal(record.keySent, false, `${record.url} got the key.`);
        assert.equal(record.authorization, false, `${record.url} got an Authorization header.`);
      }
    }
    assert.deepEqual(web.unexpected, []);
  }

  /**
   * Check what every allowed call has in common: one card before any contact, the
   * partner's exact named network and bridge, the key only on the router, and the answer.
   *
   * :param setup: The setup.
   * :param run: The run.
   */
  static checkAllowedCall(setup, run) {
    const web = setup.web;
    assert.equal(run.cards.length, 1, "Expected exactly one consent card.");
    const card = run.cards[0];
    assert.ok(setup.label, `The calling site has no link_labels entry for ${setup.spec.partnerUrl}.`);
    assert.equal(card.peerLabel, setup.label);
    // The calling site writes the label itself, so check that it names the partner's site.
    const brand = String(setup.partner.manifest.brand || "").toLowerCase();
    for (const word of setup.label.toLowerCase().split(/\s+/)) {
      assert.ok(brand.includes(word), `The card names "${setup.label}", but the partner's brand is "${setup.partner.manifest.brand}".`);
    }
    assert.equal(card.peerOrigin, setup.partnerHost);
    assert.equal(card.requestText, setup.spec.request);
    assert.deepEqual(LinkingTest.paths(web.requests.slice(0, card.before), setup.partnerOrigin), [], "The partner was contacted before the visitor answered the card.");
    // After Allow: the partner's manifest, the named network's file and links.json, then its bridge.
    assert.deepEqual(LinkingTest.paths(web.requestsTo(setup.partnerOrigin, "runtime"), setup.partnerOrigin), [
      "/agent-manifest.json",
      `/${setup.partner.file}`,
      "/links.json",
    ]);
    assert.equal(web.frames.length, 1, "Expected one bridge frame.");
    assert.equal(web.frames[0].src, `${setup.partnerOrigin}/bridge/action-bridge.html`);
    assert.equal(web.frames[0].sandbox, "allow-scripts allow-same-origin");
    assert.equal(web.frames[0].ready, true, `The bridge never said it was ready: ${web.frames[0].error}`);
    assert.deepEqual(web.frames[0].shared, setup.shared.actions, "The bridge shared other actions than its module lists for this caller.");
    assert.deepEqual(web.frames[0].executed, [], "The bridge ran an action, but the partner called none.");
    assert.deepEqual(web.dialogs, []);
    LinkingTest.checkKeyOnlyOnRouter(web);
    // The partner runs on the visitor's router and key, with only the request.
    const partnerChats = setup.router.partnerChats();
    assert.ok(partnerChats.length >= 1, "The partner made no model call.");
    for (const chat of partnerChats) {
      assert.equal(chat.keyOk, true, "A partner model call did not carry the visitor's key.");
    }
    assert.deepEqual(partnerChats[0].roles, ["system", "user"]);
    assert.deepEqual(partnerChats[0].websiteTools, setup.shared.tools, "The partner was offered other website tools than its site shares with this caller.");
    assert.equal(partnerChats[0].noActionsNote, false, "The partner's prompt has the runtime's no-actions note.");
    // One local run of the exact network the calling site names.
    const calls = LinkingTest.events(run.trace, "remote_call", "start");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, "fetch-and-run-locally");
    assert.equal(calls[0].network, setup.partner.name);
    assert.equal(`${setup.partnerOrigin}/${calls[0].network}`, setup.spec.partnerUrl);
    assert.deepEqual(Object.keys(calls[0].requestPayload.sly_data || {}), []);
    const flags = MockRouter.flags({
      websiteTools: setup.shared.tools,
      noActionsNote: false,
    });
    assert.equal(run.result.text, `CALLER_FINAL: PARTNER_ANSWER: ${flags}`);
  }

  /**
   * L1 and L4: with no visitor model, one card, then the partner's files and bridge, the
   * partner on the calling site's model, and the key only on the router.
   *
   * :param direction: The direction's name.
   * :param t: The test context.
   */
  static async testAllowedCall(direction, t) {
    const setup = await LinkingTest.setUp(direction, 1);
    assert.ok(setup.callerModel, "The calling site's front agent names no model.");
    if (setup.partnerModel === setup.callerModel) {
      const other = LinkingTest.servePartnerOnOtherModel(setup);
      t.diagnostic(`Both sites name ${setup.callerModel}, so the partner's network is served naming ${other}, to show which site chose the partner's model.`);
    }
    const run = await LinkingTest.run(setup, "", "allow");
    LinkingTest.checkAllowedCall(setup, run);
    for (const chat of setup.router.partnerChats()) {
      assert.equal(chat.model, setup.callerModel, "The partner did not use the calling site's model.");
    }
    for (const chat of setup.router.callerChats()) {
      assert.equal(chat.model, setup.callerModel);
    }
  }

  /**
   * L2: a model the visitor picked is used by both sites.
   *
   * :param direction: The direction's name.
   */
  static async testVisitorModel(direction) {
    const setup = await LinkingTest.setUp(direction, 1);
    const run = await LinkingTest.run(setup, LinkingTest.VISITOR_MODEL, "allow");
    LinkingTest.checkAllowedCall(setup, run);
    for (const record of setup.router.records) {
      if (record.kind === "chat") {
        assert.equal(record.model, LinkingTest.VISITOR_MODEL, `A ${record.role} model call did not use the visitor's model.`);
      }
    }
  }

  /**
   * L3: when the visitor declines, nothing at all goes to the partner.
   *
   * :param direction: The direction's name.
   */
  static async testDecline(direction) {
    const setup = await LinkingTest.setUp(direction, 1);
    const run = await LinkingTest.run(setup, "", "decline");
    assert.equal(run.cards.length, 1);
    assert.deepEqual(setup.web.requestsTo(setup.partnerOrigin, null), [], "A declined call contacted the partner.");
    assert.deepEqual(setup.web.frames, []);
    assert.deepEqual(setup.router.partnerChats(), []);
    assert.equal(run.result.text, `CALLER_FINAL: The user declined to contact ${setup.partnerHost}. Proceed without it and note that to the user.`);
  }

  /**
   * L5: a partner that would call back the calling site, closing a cycle, is not offered
   * that tool, so the visitor sees one card. Saltline and the desk call each other, so
   * the served copies already close the cycle; if a partner did not, the test adds the call.
   *
   * :param direction: The direction's name.
   * :param t: The test context.
   */
  static async testNoCallBack(direction, t) {
    const setup = await LinkingTest.setUp(direction, 1);
    const callerUrl = `${setup.callerOrigin}/${setup.caller.name}`;
    if (!LinkingTest.lists(setup.partner.config, callerUrl)) {
      const config = structuredClone(setup.partner.config);
      for (const agent of config.tools) {
        if (agent.name === setup.partner.network.findFrontMan()) {
          agent.tools = (agent.tools || []).concat([callerUrl]);
        }
      }
      setup.web.replace(`${setup.partnerOrigin}/${setup.partner.file}`, config);
      t.diagnostic(`The partner's network does not call ${callerUrl}, so the test adds that call.`);
    }
    const run = await LinkingTest.run(setup, "", "allow");
    assert.equal(run.cards.length, 1, "Expected exactly one consent card.");
    const partnerChats = setup.router.partnerChats();
    assert.ok(partnerChats.length >= 1, "The partner made no model call.");
    const callBack = safeName(parseExternalAgent(callerUrl, setup.partnerOrigin).agentName);
    assert.ok(!partnerChats[0].tools.includes(callBack), `The partner was offered ${callBack}, which calls back the calling site.`);
    const skips = LinkingTest.events(run.trace, "composition_skip", "note");
    assert.equal(skips.length, 1);
    assert.equal(skips[0].target, callerUrl);
    assert.equal(skips[0].reason, "already visited in this request");
    assert.match(run.result.text, /^CALLER_FINAL: PARTNER_ANSWER: /);
  }

  /**
   * L6: a second call to the same partner in one visitor message is over the per-partner
   * budget. It is skipped with a message the visitor sees, and the partner runs once.
   *
   * :param direction: The direction's name.
   * :param t: The test context.
   */
  static async testSecondCallSkipped(direction, t) {
    const setup = await LinkingTest.setUp(direction, 2);
    const run = await LinkingTest.run(setup, "", "allow");
    // The runtime shows the card before it checks the limits, so each call has one.
    t.diagnostic(`Consent cards shown: ${run.cards.length}`);
    assert.equal(LinkingTest.events(run.trace, "remote_call", "start").length, 1, "The partner ran more than once.");
    assert.equal(setup.router.partnerChats().length, 1);
    const limits = LinkingTest.events(run.trace, "composition_limit", "note");
    assert.equal(limits.length, 1);
    assert.equal(limits[0].target, setup.spec.partnerUrl);
    const results = LinkingTest.lastResults(setup.router);
    assert.equal(results.length, 2);
    assert.match(MockRouter.partnerText(results[0]), /^PARTNER_ANSWER: /);
    const skipped = `Skipped ${setup.label}: that network was already consulted for this query. Continue with available results and do not retry it.`;
    assert.equal(results[1], skipped);
    assert.equal(run.result.text, `CALLER_FINAL: ${skipped}`);
    assert.deepEqual(LinkingTest.paths(setup.web.requestsTo(setup.partnerOrigin, "runtime"), setup.partnerOrigin), [
      "/agent-manifest.json",
      `/${setup.partner.file}`,
      "/links.json",
    ]);
  }

  /**
   * Check that a call the calling site's policy refuses contacts no one and gives a
   * visible error.
   *
   * :param setup: The setup.
   * :param run: The run.
   */
  static checkRefused(setup, run) {
    assert.deepEqual(setup.web.requestsTo(setup.partnerOrigin, null), [], "A refused call contacted the partner.");
    assert.deepEqual(setup.web.frames, []);
    assert.deepEqual(setup.router.partnerChats(), []);
    const error = `Error from tool '${setup.tool}': Policy: ${setup.partnerHost} is not in ${setup.caller.name}'s allowed_peers; refusing to contact it.`;
    assert.deepEqual(LinkingTest.lastResults(setup.router), [error]);
    assert.equal(run.result.text, `CALLER_FINAL: ${error}`);
    LinkingTest.checkKeyOnlyOnRouter(setup.web);
  }

  /**
   * L7: when the calling site's manifest does not allow the partner's origin, the runtime
   * refuses the call and contacts no one.
   *
   * :param direction: The direction's name.
   * :param t: The test context.
   */
  static async testPolicyRefusal(direction, t) {
    const setup = await LinkingTest.setUp(direction, 1);
    const manifest = structuredClone(setup.callerManifest);
    const allowed = [];
    for (const origin of manifest.allowed_peers || []) {
      if (origin !== setup.partnerOrigin) {
        allowed.push(origin);
      }
    }
    manifest.allowed_peers = allowed;
    setup.web.replace(`${setup.callerOrigin}/agent-manifest.json`, manifest);
    const run = await LinkingTest.run(setup, "", "allow");
    // The runtime shows the card before it checks the policy.
    t.diagnostic(`Consent cards shown: ${run.cards.length}`);
    LinkingTest.checkRefused(setup, run);
  }

  /**
   * L14: with an open peer_policy whose deny_origins names the partner, the runtime
   * refuses the call, even though the partner is also in allowed_peers.
   *
   * :param direction: The direction's name.
   * :param t: The test context.
   */
  static async testDeniedOrigin(direction, t) {
    const setup = await LinkingTest.setUp(direction, 1);
    const manifest = structuredClone(setup.callerManifest);
    manifest.peer_policy = {
      mode: "open",
      deny_origins: [setup.partnerOrigin],
    };
    setup.web.replace(`${setup.callerOrigin}/agent-manifest.json`, manifest);
    const run = await LinkingTest.run(setup, "", "allow");
    t.diagnostic(`Consent cards shown: ${run.cards.length}`);
    LinkingTest.checkRefused(setup, run);
  }

  /**
   * L9: a partner network that fails validation never runs: the calling site gets an
   * "Error from tool" result, and the partner makes no model call.
   *
   * :param direction: The direction's name.
   */
  static async testInvalidPartner(direction) {
    const setup = await LinkingTest.setUp(direction, 1);
    const config = structuredClone(setup.partner.config);
    const front = setup.partner.network.findFrontMan();
    for (const agent of config.tools) {
      if (agent.name === front) {
        agent.tools = (agent.tools || []).concat(["no_such_tool"]);
      }
    }
    setup.web.replace(`${setup.partnerOrigin}/${setup.partner.file}`, config);
    const run = await LinkingTest.run(setup, "", "allow");
    assert.equal(run.cards.length, 1);
    assert.deepEqual(setup.router.partnerChats(), [], "A partner that fails validation made a model call.");
    assert.deepEqual(setup.web.frames, []);
    const error = `Error from tool '${setup.tool}': Network '${setup.partner.name}' (${setup.partnerHost}) failed validation: Agent '${front}' references missing tool 'no_such_tool'.`;
    assert.deepEqual(LinkingTest.lastResults(setup.router), [error]);
    assert.equal(run.result.text, `CALLER_FINAL: ${error}`);
  }

  /**
   * L11: a partner's agent calls a read its site's bridge shares with the calling site. The
   * runtime opens a second frame on the partner's origin, the partner's own code runs
   * there, and its result reaches the partner's agent and then the calling site.
   *
   * :param direction: The direction's name.
   * :param t: The test context.
   */
  static async testPartnerRead(direction, t) {
    const setup = await LinkingTest.setUp(direction, 1);
    const read = await LinkingTest.readFor(setup.spec.partner);
    assert.ok(read, "No read is scripted for this partner.");
    assert.ok(setup.shared.tools.includes(read.tool), `The partner's site does not share ${read.tool} with ${setup.callerOrigin}.`);
    setup.router.read(read.tool, read.args);
    const run = await LinkingTest.run(setup, "", "allow");
    const web = setup.web;
    assert.equal(run.cards.length, 1, "Expected exactly one consent card.");
    // One frame for the catalog, then a new one for the read, both on the partner's origin.
    assert.equal(web.frames.length, 2, "Expected a bridge frame for the catalog and one for the read.");
    for (const frame of web.frames) {
      assert.equal(frame.src, `${setup.partnerOrigin}/bridge/action-bridge.html`);
      assert.equal(frame.ready, true, `A bridge frame never said it was ready: ${frame.error}`);
    }
    assert.deepEqual(web.frames[1].executed, [read.tool.slice(MockRouter.WEBSITE_TOOL.length)]);
    assert.deepEqual(web.dialogs, [], "A read asked the visitor something.");
    const partnerChats = setup.router.partnerChats();
    assert.equal(partnerChats.length, 2, "Expected the partner's call and its answer after the read.");
    const result = partnerChats[1].toolResults[0];
    assert.match(result, /"status":"succeeded"/, result);
    if (read.reportsOk) assert.match(result, /"ok":true/, result);
    const keys = Object.keys(JSON.parse(partnerChats[1].lastToolResult).result).join(",");
    assert.ok(keys.includes(read.key), `The read's result has no ${read.key}: ${keys}`);
    assert.equal(run.result.text, `CALLER_FINAL: PARTNER_ANSWER: ${read.tool} said status succeeded; result keys ${keys}`);
    LinkingTest.checkKeyOnlyOnRouter(web);
  }

  /**
   * L15 (Open Counter): Saltline's agent, running for the desk, may ask for a hold with
   * website_hold_bikes, the one write Saltline shares with the desk. A write never runs in
   * the hidden frame: the runtime offers to open Saltline's own window first. Here the
   * visitor does not open it (the test web blocks pop-ups and cancels dialogs), so nothing
   * is held and the agent gets no success.
   */
  static async testPartnerWriteNeedsWindow() {
    const setup = await LinkingTest.setUp("desk-to-saltline", 1);
    assert.ok(setup.shared.tools.includes("website_hold_bikes"), "Saltline does not share hold_bikes with the desk.");
    setup.router.read("website_hold_bikes", { bike: "ebike", count: 2, date: "2099-01-03", duration: "full" });
    const run = await LinkingTest.run(setup, "", "allow");
    const web = setup.web;
    assert.equal(run.cards.length, 1, "Expected exactly one consent card.");
    for (const frame of web.frames) {
      assert.deepEqual(frame.executed || [], [], "A write ran in a hidden frame.");
    }
    assert.equal(web.dialogs.length, 1, `Expected one offer to open Saltline's window: ${JSON.stringify(web.dialogs)}`);
    assert.match(web.dialogs[0], new RegExp(SALTLINE_ORIGIN.replace(/[.]/g, "[.]")));
    const partnerChats = setup.router.partnerChats();
    const result = partnerChats.at(-1).toolResults[0];
    assert.match(result, /action not started/, result);
    assert.doesNotMatch(result, /"status":"succeeded"/, result);
    assert.doesNotMatch(result, /SL-\d{4}/, result);
    LinkingTest.checkKeyOnlyOnRouter(web);
  }

  /**
   * L12: the partner's manifest names its own router, with no key of its own. The partner
   * still runs on the visitor's router, nothing goes to the partner's router, and no site
   * gets the key.
   *
   * :param direction: The direction's name.
   */
  static async testPeerRouterIgnored(direction) {
    const setup = await LinkingTest.setUp(direction, 1);
    const manifest = structuredClone(setup.partner.manifest);
    manifest.llm_router = {
      base_url: LinkingTest.PEER_ROUTER,
      mock: false,
      byok_router: LinkingTest.PEER_ROUTER,
    };
    setup.web.replace(`${setup.partnerOrigin}/agent-manifest.json`, manifest);
    const run = await LinkingTest.run(setup, "", "allow");
    LinkingTest.checkAllowedCall(setup, run);
    assert.deepEqual(LinkingTest.paths(setup.web.requests, new URL(LinkingTest.PEER_ROUTER).origin), [], "A request went to the router the partner names.");
    for (const record of setup.router.records) {
      if (record.kind === "chat") {
        assert.equal(record.keyOk, true, `A ${record.role} model call did not reach the visitor's router with the key.`);
      }
    }
  }

  /**
   * L13: the visitor's private context for the turn (sly_data) stays with the calling
   * site. The partner's run gets empty sly_data, and none of the private values appear in
   * any model request the partner makes or in any request to the partner's origin.
   *
   * :param direction: The direction's name.
   */
  static async testPrivateContext(direction) {
    const setup = await LinkingTest.setUp(direction, 1);
    const front = setup.caller.network.getAgentSpec(setup.caller.network.findFrontMan());
    assert.equal((front.allow || {}).to_downstream, undefined, "The calling site's front agent passes sly_data downstream.");
    const slyData = {
      visitor_name: "Sam Ortiz",
      visitor_email: "sam.ortiz@example.invalid",
      hold_code: "SL-PRIVATE-4821",
      backend_token: "tok-private-not-for-peers",
    };
    const secrets = Object.values(slyData);
    setup.router.watch(secrets);
    const run = await LinkingTest.run(setup, "", "allow", slyData);
    LinkingTest.checkAllowedCall(setup, run);
    const calls = LinkingTest.events(run.trace, "remote_call", "start");
    assert.deepEqual(calls[0].requestPayload.sly_data, {});
    for (const chat of setup.router.partnerChats()) {
      assert.deepEqual(chat.watchedSeen, [], "A partner model request held private context.");
    }
    for (const record of setup.web.requestsTo(setup.partnerOrigin, null)) {
      for (const secret of secrets) {
        assert.ok(!record.url.includes(secret) && !record.url.includes(encodeURIComponent(secret)), `${record.url} holds private context.`);
      }
    }
  }

  /**
   * L10: a second hop. The fixture caller asks the visitor desk, and the desk's network
   * asks Saltline. Each hop shows its own card before any contact, every model call runs
   * on the fixture caller's model, and the key goes only to the router. With the desk's
   * allowed_peers empty, the second hop is refused by the desk's own policy, and Saltline
   * is never contacted.
   *
   * :param allowed: False to serve the desk with an empty allowed_peers.
   */
  static async testSecondHop(allowed) {
    const setup = await LinkingTest.setUpSecondHop(allowed);
    const run = await LinkingTest.run(setup, "", "allow");
    const web = setup.web;
    const saltline = LinkingTest.ORIGINS.saltline;
    assert.ok(run.cards.length >= 1, "No card was shown for the visitor desk.");
    assert.equal(run.cards[0].peerLabel, setup.label);
    assert.equal(run.cards[0].peerOrigin, new URL(setup.partnerOrigin).host);
    assert.equal(run.cards[0].requestText, LinkingTest.SECOND_HOP.request);
    assert.deepEqual(LinkingTest.paths(web.requests.slice(0, run.cards[0].before), setup.partnerOrigin), [], "The visitor desk was contacted before its card was answered.");
    LinkingTest.checkKeyOnlyOnRouter(web);
    assert.ok(setup.callerModel, "The fixture caller's front agent names no model.");
    for (const record of setup.router.records) {
      if (record.kind === "chat") {
        assert.equal(record.model, setup.callerModel, `A ${record.role} model call did not use the calling site's model.`);
        assert.equal(record.keyOk, true, `A ${record.role} model call did not carry the visitor's key.`);
      }
    }
    const deskChats = setup.router.partnerChats();
    assert.ok(deskChats.length >= 2, "The visitor desk never got Saltline's answer.");
    if (allowed) {
      assert.equal(run.cards.length, 2, "Expected one card for each hop.");
      assert.equal(run.cards[1].peerLabel, setup.saltlineLabel);
      assert.equal(run.cards[1].peerOrigin, new URL(saltline).host);
      assert.equal(run.cards[1].requestText, LinkingTest.SECOND_HOP.onward);
      assert.deepEqual(LinkingTest.paths(web.requests.slice(0, run.cards[1].before), saltline), [], "Saltline was contacted before its card was answered.");
      assert.ok(setup.router.nestedChats().length >= 1, "Saltline made no model call.");
      const calls = LinkingTest.events(run.trace, "remote_call", "start");
      assert.deepEqual(calls.map((call) => call.network), ["port_gable_desk", "saltline_counter"]);
      const flags = MockRouter.flags({
        websiteTools: setup.nestedShared.tools,
        noActionsNote: false,
      });
      assert.equal(run.result.text, `CALLER_FINAL: PARTNER_ANSWER: NESTED_ANSWER: ${flags}`);
    } else {
      assert.equal(run.cards.length, 2, "Expected a card for each hop, the second before the policy check.");
      assert.deepEqual(LinkingTest.paths(web.requests, saltline), [], "Saltline was contacted although the desk's allowed_peers is empty.");
      assert.equal(deskChats.at(-1).toolResults[0], `Error from tool 'saltline_counter': Policy: ${new URL(SALTLINE_ORIGIN).host} is not in port_gable_desk's allowed_peers; refusing to contact it.`);
      assert.match(run.result.text, /^CALLER_FINAL: PARTNER_ANSWER: Error from tool 'saltline_counter': Policy: /);
    }
  }
}

// Every direction runs every case in CASES.
for (const direction of Object.keys(LinkingTest.DIRECTIONS)) {
  const spec = LinkingTest.DIRECTIONS[direction];
  for (const item of LinkingTest.CASES) {
    const id = item.id === "L1" && spec.caller !== "caller" ? "L4" : item.id;
    test(`${id} ${LinkingTest.TITLES[spec.caller]} -> ${LinkingTest.TITLES[spec.partner]}: ${item.text}`, LinkingTest[item.method].bind(null, direction));
  }
}
test("L10 fixture caller -> visitor desk -> Saltline: each hop asks first, all on the caller's model", LinkingTest.testSecondHop.bind(null, true));
test("L10 fixture caller -> visitor desk -> Saltline: the desk's own allowed_peers refuses the second hop", LinkingTest.testSecondHop.bind(null, false));
test("L15 visitor desk -> Saltline: a hold asks to open Saltline's own window and never runs in the hidden frame", LinkingTest.testPartnerWriteNeedsWindow);
