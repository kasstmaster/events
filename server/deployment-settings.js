// Wrangler substitutes the reviewed environment settings when it bundles the
// application. Node and the production build use the established defaults.
const production = {
  gatherOrigin: "https://gather.ilymmd.com",
  householdSuffix: ".ilymmd.com",
  workerName: "events",
  gatewayName: "events-household-gateway",
  routingAccount: "e8cdf5b38fa02d2d1b7f30f2389888b7",
  routingZone: "1ebdc745bcaf7f2c3c82e71b9e2744c1",
  releaseBranch: "main",
  indexable: true,
};

export const deployment =
  typeof GATHER_DEPLOYMENT_SETTINGS === "undefined"
    ? production
    : GATHER_DEPLOYMENT_SETTINGS;
