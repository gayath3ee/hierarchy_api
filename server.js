const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

// Identity fields are kept here for easy configuration.
const FULL_NAME = "gayathridevi";
const DATE_DDMMYYYY = "11052005";
const EMAIL_ID = "ge2442@srmist.edu.in";
const COLLEGE_ROLL_NUMBER = "RA2311026020004";

function buildUserId(fullName, dateString) {
  return `${fullName.toLowerCase().replace(/\s+/g, "")}_${dateString}`;
}

const USER_ID = buildUserId(FULL_NAME, DATE_DDMMYYYY);

app.use(cors());
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

function normalizeInvalidEntry(value) {
  if (typeof value === "string") {
    return value.trim();
  }

  return String(value);
}

function parseEdges(data) {
  const invalidEntries = [];
  const duplicateEdges = [];
  const duplicateSeen = new Set();

  const seenValidEdges = new Set();
  const childToParent = new Map();
  const adjacency = new Map();

  function addNode(node) {
    if (!adjacency.has(node)) {
      adjacency.set(node, new Set());
    }
  }

  for (const rawEntry of data) {
    const trimmed = typeof rawEntry === "string" ? rawEntry.trim() : "";

    if (!trimmed) {
      invalidEntries.push(normalizeInvalidEntry(rawEntry));
      continue;
    }

    if (!/^[A-Z]->[A-Z]$/.test(trimmed)) {
      invalidEntries.push(trimmed);
      continue;
    }

    const [parent, child] = trimmed.split("->");

    if (parent === child) {
      invalidEntries.push(trimmed);
      continue;
    }

    if (seenValidEdges.has(trimmed)) {
      if (!duplicateSeen.has(trimmed)) {
        duplicateEdges.push(trimmed);
        duplicateSeen.add(trimmed);
      }
      continue;
    }
    seenValidEdges.add(trimmed);

    // Multi-parent rule: keep only the first parent edge for each child.
    if (childToParent.has(child)) {
      continue;
    }

    childToParent.set(child, parent);
    addNode(parent);
    addNode(child);
    adjacency.get(parent).add(child);
  }

  return { invalidEntries, duplicateEdges, childToParent, adjacency };
}

function buildUndirectedGraph(adjacency) {
  const undirected = new Map();

  function addNode(node) {
    if (!undirected.has(node)) {
      undirected.set(node, new Set());
    }
  }

  for (const [parent, children] of adjacency.entries()) {
    addNode(parent);

    for (const child of children) {
      addNode(child);
      undirected.get(parent).add(child);
      undirected.get(child).add(parent);
    }
  }

  return undirected;
}

function getConnectedComponents(undirectedGraph) {
  const components = [];
  const visited = new Set();
  const nodes = [...undirectedGraph.keys()].sort();

  for (const startNode of nodes) {
    if (visited.has(startNode)) {
      continue;
    }

    const stack = [startNode];
    const component = [];

    while (stack.length > 0) {
      const node = stack.pop();

      if (visited.has(node)) {
        continue;
      }

      visited.add(node);
      component.push(node);

      const neighbors = [...(undirectedGraph.get(node) || [])].sort().reverse();
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          stack.push(neighbor);
        }
      }
    }

    component.sort();
    components.push(component);
  }

  return components;
}

function componentHasCycle(componentNodes, adjacency) {
  const inComponent = new Set(componentNodes);
  const state = new Map();

  function dfs(node) {
    state.set(node, 1);

    for (const child of adjacency.get(node) || []) {
      if (!inComponent.has(child)) {
        continue;
      }

      const childState = state.get(child) || 0;
      if (childState === 1) {
        return true;
      }

      if (childState === 0 && dfs(child)) {
        return true;
      }
    }

    state.set(node, 2);
    return false;
  }

  for (const node of componentNodes) {
    if ((state.get(node) || 0) === 0 && dfs(node)) {
      return true;
    }
  }

  return false;
}

function buildTree(node, adjacency) {
  const children = [...(adjacency.get(node) || [])].sort();
  const subtree = {};

  for (const child of children) {
    subtree[child] = buildTree(child, adjacency);
  }

  return subtree;
}

function calculateDepth(node, adjacency) {
  const children = [...(adjacency.get(node) || [])];

  if (children.length === 0) {
    return 1;
  }

  let longestChildDepth = 0;
  for (const child of children) {
    longestChildDepth = Math.max(longestChildDepth, calculateDepth(child, adjacency));
  }

  return longestChildDepth + 1;
}

function buildHierarchies(adjacency, childToParent) {
  const undirectedGraph = buildUndirectedGraph(adjacency);
  const components = getConnectedComponents(undirectedGraph);
  const hierarchies = [];

  for (const component of components) {
    const hasCycle = componentHasCycle(component, adjacency);

    if (hasCycle) {
      hierarchies.push({
        root: component[0],
        tree: {},
        has_cycle: true
      });
      continue;
    }

    const roots = component.filter((node) => !childToParent.has(node)).sort();
    const root = roots[0] || component[0];

    hierarchies.push({
      root,
      tree: { [root]: buildTree(root, adjacency) },
      depth: calculateDepth(root, adjacency)
    });
  }

  hierarchies.sort((a, b) => a.root.localeCompare(b.root));
  return hierarchies;
}

function buildSummary(hierarchies) {
  let totalTrees = 0;
  let totalCycles = 0;
  let largestTreeRoot = "";
  let maxDepth = 0;

  for (const hierarchy of hierarchies) {
    if (hierarchy.has_cycle) {
      totalCycles += 1;
      continue;
    }

    totalTrees += 1;

    if (hierarchy.depth > maxDepth) {
      maxDepth = hierarchy.depth;
      largestTreeRoot = hierarchy.root;
      continue;
    }

    if (hierarchy.depth === maxDepth && (largestTreeRoot === "" || hierarchy.root < largestTreeRoot)) {
      largestTreeRoot = hierarchy.root;
    }
  }

  return {
    total_trees: totalTrees,
    total_cycles: totalCycles,
    largest_tree_root: largestTreeRoot
  };
}

function buildBfhlResponse(data) {
  const { invalidEntries, duplicateEdges, childToParent, adjacency } = parseEdges(data);
  const hierarchies = buildHierarchies(adjacency, childToParent);

  return {
    user_id: USER_ID,
    email_id: EMAIL_ID,
    college_roll_number: COLLEGE_ROLL_NUMBER,
    hierarchies,
    invalid_entries: invalidEntries,
    duplicate_edges: duplicateEdges,
    summary: buildSummary(hierarchies)
  };
}

app.post("/bfhl", (req, res) => {
  if (!req.body || !Array.isArray(req.body.data)) {
    return res.status(400).json({
      error: "Request body must be an object with a data array."
    });
  }

  return res.json(buildBfhlResponse(req.body.data));
});

app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && Object.prototype.hasOwnProperty.call(err, "body")) {
    return res.status(400).json({ error: "Invalid JSON body." });
  }

  return next(err);
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

module.exports = { app, buildBfhlResponse };
