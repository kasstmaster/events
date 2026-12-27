import { fail, id } from "./model.js";

const kind = "family-relationship";
const platform = "platform";

export const relationshipLabels = {
  Parent: "parent",
  Mother: "parent",
  Father: "parent",
  "Adoptive mother": "parent",
  "Adoptive father": "parent",
  Stepparent: "stepParent",
  Stepmother: "stepParent",
  Stepfather: "stepParent",
  Child: "child",
  Son: "child",
  Daughter: "child",
  "Adoptive son": "child",
  "Adoptive daughter": "child",
  Stepchild: "stepChild",
  Stepson: "stepChild",
  Stepdaughter: "stepChild",
  Sibling: "sibling",
  Brother: "sibling",
  Sister: "sibling",
  Cousin: "cousin",
  "Second cousin": "secondCousin",
  "Cousin once removed": "cousinOnceRemoved",
  Aunt: "auntOrUncle",
  Uncle: "auntOrUncle",
  "Parent’s sibling": "auntOrUncle",
  Niece: "nieceOrNephew",
  Nephew: "nieceOrNephew",
  "Sibling’s child": "nieceOrNephew",
  Grandparent: "grandparent",
  Grandmother: "grandparent",
  Grandfather: "grandparent",
  Grandchild: "grandchild",
  Grandson: "grandchild",
  Granddaughter: "grandchild",
  Partner: "partner",
  Spouse: "spouse",
};

const inverse = {
  parent: "child",
  child: "parent",
  stepParent: "stepChild",
  stepChild: "stepParent",
  auntOrUncle: "nieceOrNephew",
  nieceOrNephew: "auntOrUncle",
  grandparent: "grandchild",
  grandchild: "grandparent",
};
const defaultLabel = {
  parent: "Parent",
  child: "Child",
  stepParent: "Stepparent",
  stepChild: "Stepchild",
  sibling: "Sibling",
  cousin: "Cousin",
  secondCousin: "Second cousin",
  cousinOnceRemoved: "Cousin once removed",
  auntOrUncle: "Parent’s sibling",
  nieceOrNephew: "Sibling’s child",
  grandparent: "Grandparent",
  grandchild: "Grandchild",
  partner: "Partner",
  spouse: "Spouse",
};
const genderedLabels = {
  parent: ["Mother", "Father"],
  child: ["Daughter", "Son"],
  stepParent: ["Stepmother", "Stepfather"],
  stepChild: ["Stepdaughter", "Stepson"],
  sibling: ["Sister", "Brother"],
  auntOrUncle: ["Aunt", "Uncle"],
  nieceOrNephew: ["Niece", "Nephew"],
  grandparent: ["Grandmother", "Grandfather"],
  grandchild: ["Granddaughter", "Grandson"],
};
const genderOf = (label = "") => {
  const name = label.toLowerCase();
  if (
    /\b(?:woman|mother|stepmother|stepdaughter|daughter|sister|aunt|niece|grandmother|granddaughter)\b/.test(
      name,
    )
  )
    return 0;
  if (
    /\b(?:man|father|stepfather|stepson|son|brother|uncle|nephew|grandfather|grandson)\b/.test(
      name,
    )
  )
    return 1;
  return undefined;
};
const labelFor = (type, person) =>
  (person &&
    genderedLabels[type]?.[person.gender ?? genderOf(person.relationship)]) ||
  defaultLabel[type];

export function familyConnections(store, participants) {
  return store
    .list(kind, platform)
    .map(({ id, version, first, second, relation, reciprocal }) => ({
      id,
      version,
      first,
      second,
      relation,
      reciprocal,
      firstName: participants.get(first)?.name || "",
      secondName: participants.get(second)?.name || "",
    }));
}

function isAncestor(candidate, descendant, participants, connections) {
  const parents = new Map();
  const add = (child, parent) => {
    if (!parents.has(child)) parents.set(child, []);
    parents.get(child).push(parent);
  };
  for (const { key, parent } of participants.values())
    if (parent) add(key, parent);
  for (const { first, second, relation } of connections) {
    if (relationshipLabels[relation] === "parent") add(second, first);
    if (relationshipLabels[relation] === "child") add(first, second);
  }
  const seen = new Set(),
    pending = [descendant];
  while (pending.length) {
    const person = pending.pop();
    if (person === candidate) return true;
    if (seen.has(person)) continue;
    seen.add(person);
    pending.push(...(parents.get(person) || []));
  }
  return false;
}

export function updateFamilyConnection(store, participants, input) {
  return store.transaction(() => {
    const current = input.id ? store.get(kind, input.id, platform) : null;
    if (input.id && (!current || current.version !== input.version))
      fail(409, "This relationship changed. Reload Family History.");
    if (input.remove === true) {
      if (!current) fail(404, "Relationship unavailable.");
      store.remove(kind, current.id, platform, current.version);
      return;
    }
    const first = participants.get(input.first),
      second = participants.get(input.second);
    if (!first?.active || !second?.active || first.key === second.key)
      fail(400, "Choose two different people from active households.");
    const relation = input.relation,
      reciprocal = input.reciprocal || "";
    const type =
      Object.hasOwn(relationshipLabels, relation) &&
      relationshipLabels[relation];
    if (
      !type ||
      (reciprocal && relationshipLabels[reciprocal] !== (inverse[type] || type))
    )
      fail(400, "Choose matching relationship labels for both relatives.");
    const connections = familyConnections(store, participants).filter(
      (entry) => entry.id !== current?.id,
    );
    if (
      connections.some(
        (entry) =>
          (entry.first === first.key && entry.second === second.key) ||
          (entry.first === second.key && entry.second === first.key),
      )
    )
      fail(
        409,
        "These people already have a relationship. Edit that entry instead.",
      );
    if (
      (type === "parent" &&
        isAncestor(second.key, first.key, participants, connections)) ||
      (type === "child" &&
        isAncestor(first.key, second.key, participants, connections))
    )
      fail(400, "A relative cannot be their own ancestor.");
    store.put(
      kind,
      current?.id || id(),
      platform,
      { first: first.key, second: second.key, relation, reciprocal },
      current?.version,
    );
  });
}

export function deriveFamilyConnections(participants, explicit) {
  const links = new Map();
  const children = new Map();
  const siblings = new Map();
  const auntsAndUncles = new Map();
  const cousins = new Map();
  const genders = new Map();
  for (const { first, second, relation, reciprocal } of explicit) {
    for (const [key, label] of [
      [first, relation],
      [second, reciprocal],
    ]) {
      const gender = genderOf(label);
      if (gender !== undefined && !genders.has(key)) genders.set(key, gender);
    }
  }
  const describe = (key, type) =>
    labelFor(type, { ...participants.get(key), gender: genders.get(key) });
  const group = (groups, first, second) => {
    if (!groups.has(first)) groups.set(first, new Set());
    groups.get(first).add(second);
  };
  const relate = (first, second, type, label, reciprocal) => {
    if (
      first === second ||
      !participants.has(first) ||
      !participants.has(second)
    )
      return;
    const otherType = inverse[type] || type;
    const record = (key, other, relationship) => {
      if (!links.has(key)) links.set(key, new Map());
      if (!links.get(key).has(other)) links.get(key).set(other, relationship);
    };
    record(first, second, label || describe(first, type));
    record(second, first, reciprocal || describe(second, otherType));
  };
  for (const connection of explicit) {
    const { first, second, relation, reciprocal } = connection;
    const type = relationshipLabels[relation];
    if (!type || !participants.has(first) || !participants.has(second))
      continue;
    relate(first, second, type, relation, reciprocal);
    if (type === "parent") group(children, first, second);
    if (type === "child") group(children, second, first);
    if (type === "sibling") group(siblings, first, second);
    if (type === "auntOrUncle") group(auntsAndUncles, first, second);
    if (type === "nieceOrNephew") group(auntsAndUncles, second, first);
    if (type === "cousin") group(cousins, first, second);
  }
  for (const person of participants.values())
    if (person.parent && participants.has(person.parent))
      group(children, person.parent, person.key);
  for (const [parent, descendants] of children) {
    for (const child of descendants) {
      relate(parent, child, "parent");
      for (const sibling of descendants)
        if (child !== sibling) group(siblings, child, sibling);
      for (const grandchild of children.get(child) || [])
        relate(parent, grandchild, "grandparent");
    }
  }
  for (const [first, relatives] of siblings)
    for (const second of relatives) {
      relate(first, second, "sibling");
      const firstChildren = children.get(first) || [],
        secondChildren = children.get(second) || [];
      for (const child of firstChildren) relate(second, child, "auntOrUncle");
      for (const child of secondChildren) relate(first, child, "auntOrUncle");
      for (const a of firstChildren)
        for (const b of secondChildren) group(cousins, a, b);
    }
  for (const [relative, niecesAndNephews] of auntsAndUncles)
    for (const nieceOrNephew of niecesAndNephews)
      for (const child of children.get(relative) || [])
        group(cousins, child, nieceOrNephew);
  for (const [first, relatives] of cousins)
    for (const second of relatives) {
      relate(first, second, "cousin");
      const firstChildren = children.get(first) || [],
        secondChildren = children.get(second) || [];
      for (const child of firstChildren) {
        relate(child, second, "cousinOnceRemoved");
        for (const cousinChild of secondChildren)
          relate(child, cousinChild, "secondCousin");
      }
      for (const child of secondChildren)
        relate(first, child, "cousinOnceRemoved");
    }
  return links;
}
