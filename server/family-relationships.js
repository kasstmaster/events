import { fail, id } from "./model.js";

const kind = "family-relationship";
const platform = "platform";

export const relationshipLabels = {
  "No relationship": "none",
  Parent: "parent",
  Mother: "parent",
  Father: "parent",
  "Adoptive parent": "parent",
  "Adoptive mother": "parent",
  "Adoptive father": "parent",
  Stepparent: "stepParent",
  Stepmother: "stepParent",
  Stepfather: "stepParent",
  Child: "child",
  Son: "child",
  Daughter: "child",
  "Adoptive child": "child",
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
  "Cousin-in-law": "cousinInLaw",
  "Parent-in-law": "parentInLaw",
  "Child-in-law": "childInLaw",
  "Sibling-in-law": "siblingInLaw",
  "Mother-in-law": "parentInLaw",
  "Father-in-law": "parentInLaw",
  "Daughter-in-law": "childInLaw",
  "Son-in-law": "childInLaw",
  "Sister-in-law": "siblingInLaw",
  "Brother-in-law": "siblingInLaw",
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
  Husband: "spouse",
  Wife: "spouse",
};

const inverse = {
  parent: "child",
  child: "parent",
  stepParent: "stepChild",
  stepChild: "stepParent",
  parentInLaw: "childInLaw",
  childInLaw: "parentInLaw",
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
  cousinInLaw: "Cousin-in-law",
  parentInLaw: "Parent-in-law",
  childInLaw: "Child-in-law",
  siblingInLaw: "Sibling-in-law",
  cousinOnceRemoved: "Cousin once removed",
  auntOrUncle: "Parent’s sibling",
  nieceOrNephew: "Sibling’s child",
  grandparent: "Grandparent",
  grandchild: "Grandchild",
  partner: "Partner",
  spouse: "Spouse",
};
export const editableRelationshipLabel = (label) => {
  const type = relationshipLabels[label];
  return label?.startsWith("Adoptive ")
    ? type === "parent"
      ? "Adoptive parent"
      : "Adoptive child"
    : type === "none"
      ? "No relationship"
      : defaultLabel[type] || "";
};
export const editableRelationshipLabels = [
  "No relationship",
  ...Object.values(defaultLabel),
  "Adoptive parent",
  "Adoptive child",
];
export function familySex(value, required = false) {
  if (
    (!value && !required && (value === "" || value === undefined)) ||
    value === "male" ||
    value === "female"
  )
    return value || "";
  fail(400, "Choose Male or Female.");
}
const contactSexKind = "family-contact-sex";

export const contactSex = (store, household, contact) =>
  store.get(contactSexKind, contact, household)?.sex || "";

export function saveContactSex(store, household, contact, value) {
  if (value === undefined) return contactSex(store, household, contact);
  const sex = familySex(value);
  const record = store.get(contactSexKind, contact, household);
  if (sex && sex !== record?.sex)
    store.put(contactSexKind, contact, household, { sex }, record?.version);
  else if (!sex && record)
    store.remove(contactSexKind, contact, household, record.version);
  return sex;
}

const sexIndex = (sex) =>
  sex === "female" ? 0 : sex === "male" ? 1 : undefined;
const genderedLabels = {
  spouse: ["Wife", "Husband"],
  parentInLaw: ["Mother-in-law", "Father-in-law"],
  childInLaw: ["Daughter-in-law", "Son-in-law"],
  siblingInLaw: ["Sister-in-law", "Brother-in-law"],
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
    genderedLabels[type]?.[
      sexIndex(person.sex) ?? person.gender ?? genderOf(person.relationship)
    ]) ||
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

export function updateFamilyConnection(store, participants, input, canEdit) {
  return store.transaction(() => {
    const current = input.id ? store.get(kind, input.id, platform) : null;
    if (input.id && (!current || current.version !== input.version))
      fail(409, "This relationship changed. Reload Family History.");
    if (current && !canEdit(current.first, current.second))
      fail(403, "This relationship belongs to another household.");
    if (input.remove === true) {
      if (!current) fail(404, "Relationship unavailable.");
      store.remove(kind, current.id, platform, current.version);
      return;
    }
    const first = participants.get(input.first),
      second = participants.get(input.second);
    if (!first?.active || !second?.active || first.key === second.key)
      fail(400, "Choose two different people from active households.");
    if (!canEdit(first.key, second.key))
      fail(403, "This relationship belongs to another household.");
    const samePair =
      current?.first === first.key && current?.second === second.key;
    const relation =
      samePair && editableRelationshipLabel(current.relation) === input.relation
        ? current.relation
        : input.relation;
    const reciprocal =
      samePair &&
      editableRelationshipLabel(current.reciprocal) === input.reciprocal
        ? current.reciprocal
        : input.reciprocal || "";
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
    for (const [person, value] of [
      [first, input.firstSex],
      [second, input.secondSex],
    ]) {
      if (!person.contact || type === "none") continue;
      const sex = familySex(person.sex || value, true);
      if (person.sex) continue;
      saveContactSex(store, person.householdID, person.contactID, sex);
      person.sex = sex;
    }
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
  const parents = new Map();
  const spouses = new Map();
  const pairTypes = new Map();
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
  const pairKey = (first, second) => JSON.stringify([first, second]);
  for (const { first, second, relation } of explicit) {
    const type = relationshipLabels[relation];
    pairTypes.set(pairKey(first, second), type);
    pairTypes.set(pairKey(second, first), inverse[type] || type);
  }
  const allows = (first, second, type) =>
    first !== second &&
    participants.has(first) &&
    participants.has(second) &&
    (pairTypes.get(pairKey(first, second)) ?? type) === type;
  const linkParent = (parent, child) => {
    group(children, parent, child);
    group(parents, child, parent);
  };
  const record = (key, other, relationship) => {
    if (!links.has(key)) links.set(key, new Map());
    if (!links.get(key).has(other)) links.get(key).set(other, relationship);
  };
  const connectionLabel = (key, type, label, adoptive) => {
    const hasRecordedSex = sexIndex(participants.get(key)?.sex) !== undefined;
    if (adoptive && (type === "parent" || type === "child")) {
      if (
        !hasRecordedSex &&
        label &&
        label !== "Adoptive parent" &&
        label !== "Adoptive child"
      )
        return label;
      return "Adoptive " + describe(key, type).toLowerCase();
    }
    if (label && (!hasRecordedSex || !genderedLabels[type])) return label;
    return describe(key, type);
  };
  const relate = (first, second, type, label, reciprocal) => {
    if (type === "none" || !allows(first, second, type)) return;
    const adoptive =
      label?.startsWith("Adoptive ") || reciprocal?.startsWith("Adoptive ");
    record(first, second, connectionLabel(first, type, label, adoptive));
    record(
      second,
      first,
      connectionLabel(second, inverse[type] || type, reciprocal, adoptive),
    );
  };
  for (const connection of explicit) {
    const { first, second, relation, reciprocal } = connection;
    const type = relationshipLabels[relation];
    if (!type || !participants.has(first) || !participants.has(second))
      continue;
    relate(first, second, type, relation, reciprocal);
    if (type === "parent") linkParent(first, second);
    if (type === "child") linkParent(second, first);
    if (type === "spouse" || type === "partner") {
      group(spouses, first, second);
      group(spouses, second, first);
    }
    if (type === "sibling") group(siblings, first, second);
    if (type === "auntOrUncle") group(auntsAndUncles, first, second);
    if (type === "nieceOrNephew") group(auntsAndUncles, second, first);
    if (type === "cousin") group(cousins, first, second);
  }
  const adultsByHousehold = new Map();
  for (const person of participants.values())
    if (
      person.active &&
      !person.contact &&
      !person.parent &&
      person.householdID
    )
      group(adultsByHousehold, person.householdID, person.key);

  // Explicit links own the pair. A step or excluded parent cannot supply
  // downstream ancestry. Skip defaults that would create an ancestry cycle.
  const hasAncestor = (ancestor, child) => {
    const pending = [child],
      seen = new Set();
    while (pending.length) {
      const key = pending.pop();
      if (key === ancestor) return true;
      if (seen.has(key)) continue;
      seen.add(key);
      pending.push(...(parents.get(key) || []));
    }
    return false;
  };
  for (const person of participants.values()) {
    if (!person.parent) continue;
    const defaults =
      person.active &&
      !person.contact &&
      adultsByHousehold.get(person.householdID);
    for (const parent of new Set([person.parent, ...(defaults || [])]))
      if (
        allows(parent, person.key, "parent") &&
        !hasAncestor(person.key, parent)
      )
        linkParent(parent, person.key);
  }

  // Work back from explicitly linked cousins using the recorded parents.
  // Only infer a sibling bridge when both parental branches are unambiguous.
  for (const [first, relatives] of cousins)
    for (const second of relatives) {
      const firstParents = [...(parents.get(first) || [])];
      const secondParents = [...(parents.get(second) || [])];
      for (const parent of firstParents)
        if (allows(parent, second, "auntOrUncle"))
          group(auntsAndUncles, parent, second);
      for (const parent of secondParents)
        if (allows(parent, first, "auntOrUncle"))
          group(auntsAndUncles, parent, first);
      if (
        firstParents.length === 1 &&
        secondParents.length === 1 &&
        allows(firstParents[0], secondParents[0], "sibling")
      )
        group(siblings, firstParents[0], secondParents[0]);
    }
  for (const [relative, younger] of auntsAndUncles)
    for (const person of younger) {
      const known = [...(parents.get(person) || [])].filter(
        (key) => key !== relative,
      );
      if (known.length === 1 && allows(relative, known[0], "sibling"))
        group(siblings, relative, known[0]);
    }
  // A chain of sibling bridges connects the households on either side.
  // Shared-parent siblings are added below so half-sibling chains do not
  // automatically turn every attached family into siblings.
  const siblingBridges = new Map();
  for (const [first, relatives] of siblings)
    for (const second of relatives)
      if (allows(first, second, "sibling")) {
        group(siblingBridges, first, second);
        group(siblingBridges, second, first);
      }
  for (const first of siblingBridges.keys()) {
    const seen = new Set([first]);
    const pending = [...siblingBridges.get(first)];
    while (pending.length) {
      const second = pending.pop();
      if (seen.has(second)) continue;
      seen.add(second);
      if (!allows(first, second, "sibling")) continue;
      group(siblings, first, second);
      pending.push(...siblingBridges.get(second));
    }
  }
  for (const [parent, descendants] of children) {
    for (const child of descendants) {
      relate(parent, child, "parent");
      for (const sibling of descendants)
        if (allows(child, sibling, "sibling")) group(siblings, child, sibling);
    }
  }
  const lines = new Map();
  function descendantLine(root) {
    if (lines.has(root)) return lines.get(root);
    const distances = new Map([[root, 0]]);
    const queue = [root];
    for (const person of queue)
      for (const child of children.get(person) || []) {
        if (distances.has(child)) continue;
        distances.set(child, distances.get(person) + 1);
        queue.push(child);
      }
    lines.set(root, distances);
    return distances;
  }
  const great = (generations) => {
    if (generations === 1) return "Great-";
    if (generations === 2) return "Great-great-";
    return `${generations}× great-`;
  };
  for (const ancestor of children.keys())
    for (const [descendant, distance] of descendantLine(ancestor)) {
      if (distance < 2) continue;
      if (distance === 2) {
        relate(ancestor, descendant, "grandparent");
        continue;
      }
      const prefix = great(distance - 2);
      relate(
        ancestor,
        descendant,
        "extendedAncestor",
        prefix + describe(ancestor, "grandparent").toLowerCase(),
        prefix + describe(descendant, "grandchild").toLowerCase(),
      );
    }
  for (const [first, relatives] of siblings)
    for (const second of relatives) {
      if (!allows(first, second, "sibling")) continue;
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
      if (allows(relative, nieceOrNephew, "auntOrUncle")) {
        relate(relative, nieceOrNephew, "auntOrUncle");
        for (const child of children.get(relative) || [])
          if (allows(child, nieceOrNephew, "cousin"))
            group(cousins, child, nieceOrNephew);
      }
  for (const [person, partners] of spouses)
    for (const partner of partners) {
      for (const parent of parents.get(partner) || [])
        relate(parent, person, "parentInLaw");
      for (const sibling of siblings.get(partner) || [])
        if (allows(partner, sibling, "sibling"))
          relate(sibling, person, "siblingInLaw");
    }
  for (const [person, brothersAndSisters] of siblings)
    for (const sibling of brothersAndSisters) {
      if (!allows(person, sibling, "sibling")) continue;
      for (const [descendant, distance] of descendantLine(sibling)) {
        if (distance < 2) continue;
        const prefix = great(distance - 1);
        relate(
          person,
          descendant,
          "extendedAuntOrUncle",
          prefix + describe(person, "auntOrUncle").toLowerCase(),
          prefix + describe(descendant, "nieceOrNephew").toLowerCase(),
        );
      }
    }
  const inferredCousins = new Map();
  const unorderedKey = (first, second) =>
    first < second ? pairKey(first, second) : pairKey(second, first);
  const rank = ({ degree, removed, inLaw }) =>
    (degree + removed) * 2 + Number(inLaw);
  function cousinPair(first, second, degree, removed, inLaw) {
    if (first === second) return;
    const key = unorderedKey(first, second);
    const next = { first, second, degree, removed, inLaw };
    const old = inferredCousins.get(key);
    if (!old || rank(next) < rank(old)) inferredCousins.set(key, next);
  }

  // Walk each recorded cousin bridge once. Descendant distances determine
  // the cousin degree and separation, while spouse links add in-law pairs.
  const bridges = new Set();
  for (const [first, relatives] of cousins)
    for (const second of relatives) {
      const bridge = unorderedKey(first, second);
      if (bridges.has(bridge) || !allows(first, second, "cousin")) continue;
      bridges.add(bridge);
      for (const [relativeA, depthA] of descendantLine(first))
        for (const [relativeB, depthB] of descendantLine(second)) {
          const degree = Math.min(depthA, depthB) + 1;
          const removed = Math.abs(depthA - depthB);
          const branchA = [relativeA, ...(spouses.get(relativeA) || [])];
          const branchB = [relativeB, ...(spouses.get(relativeB) || [])];
          for (const personA of branchA)
            for (const personB of branchB)
              cousinPair(
                personA,
                personB,
                degree,
                removed,
                personA !== relativeA || personB !== relativeB,
              );
        }
    }
  const ordinal = (n) =>
    n +
    (n % 100 >= 11 && n % 100 <= 13
      ? "th"
      : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
  for (const {
    first,
    second,
    degree,
    removed,
    inLaw,
  } of inferredCousins.values()) {
    const title =
      degree === 1
        ? "Cousin"
        : degree === 2
          ? "Second cousin"
          : `${ordinal(degree)} cousin`;
    const distance =
      removed === 1
        ? " once removed"
        : removed === 2
          ? " twice removed"
          : removed
            ? ` ${removed} times removed`
            : "";
    const label = title + (inLaw ? "-in-law" : "") + distance;
    relate(
      first,
      second,
      relationshipLabels[label] || "extendedCousin",
      label,
      label,
    );
  }
  return links;
}
