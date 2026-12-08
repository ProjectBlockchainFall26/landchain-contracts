// Deploys a fresh LandChain system for each test file, the same way the migration does.
const LandAccessControl = artifacts.require("LandAccessControl");
const IdentityRegistry = artifacts.require("IdentityRegistry");
const TitleRegistry = artifacts.require("TitleRegistry");
const { recordHash } = require("../../scripts/record");

async function deploySystem(accounts) {
  const [registrar, idOfficer] = accounts;
  const acl = await LandAccessControl.new(registrar);
  const identity = await IdentityRegistry.new(acl.address);
  const titles = await TitleRegistry.new(acl.address, identity.address);
  await acl.grantRole(await acl.REGISTRAR_ROLE(), registrar);
  await acl.grantRole(await acl.ID_OFFICER_ROLE(), idOfficer);
  return { acl, identity, titles, registrar, idOfficer };
}

const cardHash = (n) => web3.utils.soliditySha3(`landchain-card:GHA-70000000${n}-${n}`);

async function verifiedCitizen(sys, who, n) {
  await sys.identity.submitProfile(cardHash(n), true, { from: who });
  await sys.identity.verifyProfile(who, { from: sys.idOfficer });
}

// A square boundary near Berekuso, offset so every parcel is distinct.
function square(offset = 0) {
  const lat = 5750500 + offset * 2000, lng = -227500 + offset * 2000, d = 1000;
  return { lats: [lat, lat, lat + d, lat + d], lngs: [lng, lng + d, lng + d, lng] };
}

/** The off-chain record the Lands Commission keeps for an application (only its hash goes on chain). */
function record(parcelId) {
  return {
    version: 1, parcel_id: parcelId, interest: "Customary freehold", holder: "Berekuso Stool", region: "Eastern",
    location: "Berekuso, Eastern Region", plan_number: `SGE B${parcelId.slice(-4)}/26`, gps_address: "EV-1715-0564",
    acres_x100: 620, docs: [{ doc_type: "Indenture", sha256: web3.utils.soliditySha3(parcelId) }],
    salt: web3.utils.soliditySha3(`salt:${parcelId}:${Math.random()}`).slice(0, 34),
  };
}

/** submitApplication arguments: [parcelId, lats, lngs, recordHash]. */
function application(parcelId, offset = 0) {
  const { lats, lngs } = square(offset);
  return [parcelId, lats, lngs, recordHash(record(parcelId))];
}

/** Applies, then the registrar approves. Returns the record id of the new title. */
async function titledParcel(sys, owner, parcelId, offset) {
  await sys.titles.submitApplication(...application(parcelId, offset), { from: owner });
  const appId = Number(await sys.titles.applicationCount());
  await sys.titles.approveApplication(appId, { from: sys.registrar });
  return Number(await sys.titles.recordOfParcelId(parcelId));
}

async function expectRevert(promise, message) {
  try {
    await promise;
  } catch (e) {
    const text = e.reason || e.message || "";
    assert(text.includes(message), `Expected revert "${message}", got "${text}"`);
    return;
  }
  assert.fail(`Expected revert "${message}" but the call succeeded`);
}

// Status enums as web3 returns them (strings).
const STATUS = { Pending: "0", Registered: "1", TransferPending: "2", Rejected: "3" };
const DECISION = { Waiting: "0", Approved: "1", Rejected: "2", Cancelled: "3" };

module.exports = { deploySystem, verifiedCitizen, application, record, titledParcel, expectRevert, cardHash, square, STATUS, DECISION };
