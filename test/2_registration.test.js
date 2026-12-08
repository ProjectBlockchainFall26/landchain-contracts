const { deploySystem, verifiedCitizen, application, record, expectRevert, square, STATUS, DECISION } = require("./helpers/setup");
const { recordHash } = require("../scripts/record");

contract("TitleRegistry: registration", (accounts) => {
  const ama = accounts[2], kofi = accounts[3];
  let sys;
  beforeEach(async () => {
    sys = await deploySystem(accounts);
    await verifiedCitizen(sys, ama, 1);
  });

  it("needs a verified identity to apply", async () => {
    await expectRevert(sys.titles.submitApplication(...application("GA-BRK-0015"), { from: kofi }), "Verify your identity before registering land");
  });

  it("a pending application has a record but no token", async () => {
    await sys.titles.submitApplication(...application("GA-BRK-0015"), { from: ama });
    const p = await sys.titles.getParcel(1);
    assert.equal(p.status, STATUS.Pending);
    assert.equal(p.tokenId, "0");
    assert.equal(p.owner, ama);
    assert.equal((await sys.titles.totalSupply()).toString(), "0");
  });

  it("only the registrar can approve; approval mints the title NFT to the owner", async () => {
    await sys.titles.submitApplication(...application("GA-BRK-0015"), { from: ama });
    await expectRevert(sys.titles.approveApplication(1, { from: ama }), "Only the registrar can approve a registration");
    await expectRevert(sys.titles.approveApplication(1, { from: sys.idOfficer }), "Only the registrar can approve a registration");
    const tx = await sys.titles.approveApplication(1, { from: sys.registrar });
    assert.equal(tx.logs.find((l) => l.event === "TitleMinted").args.tokenId.toString(), "1");
    assert.equal(await sys.titles.ownerOf(1), ama);
    const p = await sys.titles.getParcel(1);
    assert.equal(p.status, STATUS.Registered);
    assert.notEqual(p.registeredAt, "0");
    assert.deepEqual(await sys.titles.ownerHistory(1), [ama]);
    assert.equal((await sys.titles.getApplication(1)).decision, DECISION.Approved);
  });

  it("an application can only be decided once", async () => {
    await sys.titles.submitApplication(...application("GA-BRK-0015"), { from: ama });
    await sys.titles.approveApplication(1, { from: sys.registrar });
    await expectRevert(sys.titles.approveApplication(1, { from: sys.registrar }), "already been decided");
    await expectRevert(sys.titles.rejectApplication(1, { from: sys.registrar }), "already been decided");
  });

  it("rejecting frees the parcel id for a corrected application; no reason is stored on chain", async () => {
    await sys.titles.submitApplication(...application("GA-BRK-0015"), { from: ama });
    await expectRevert(sys.titles.rejectApplication(1, { from: ama }), "Only the registrar can reject a registration");
    const tx = await sys.titles.rejectApplication(1, { from: sys.registrar });
    assert.equal(tx.logs[0].event, "ApplicationRejected");
    assert.equal(tx.logs[0].args.reason, undefined);
    assert.equal((await sys.titles.getParcel(1)).status, STATUS.Rejected);
    await sys.titles.submitApplication(...application("GA-BRK-0015"), { from: ama });
    assert.equal((await sys.titles.recordOfParcelId("GA-BRK-0015")).toString(), "2");
  });

  it("rejects bad ids, duplicate ids, duplicate boundaries, pillars outside Ghana and a missing record hash", async () => {
    await expectRevert(sys.titles.submitApplication(...application("GA-BRK-15"), { from: ama }), "Parcel ID must look like GA-BRK-0015");
    await sys.titles.submitApplication(...application("GA-BRK-0015", 0), { from: ama });
    await expectRevert(sys.titles.submitApplication(...application("GA-BRK-0015", 1), { from: ama }), "Parcel ID GA-BRK-0015 is already used");
    await expectRevert(sys.titles.submitApplication(...application("GA-BRK-0016", 0), { from: ama }), "This boundary is already registered");
    const [, , , h] = application("GA-BRK-0017", 2);
    await expectRevert(sys.titles.submitApplication("GA-BRK-0017", [3000000, 3000000, 3001000], [0, 1000, 1000], h, { from: ama }), "All pillars must be inside Ghana");
    const { lats, lngs } = square(3);
    await expectRevert(sys.titles.submitApplication("GA-BRK-0018", lats.slice(0, 2), lngs.slice(0, 2), h, { from: ama }), "A boundary needs at least 3 corner pillars");
    await expectRevert(sys.titles.submitApplication("GA-BRK-0018", lats, lngs, "0x" + "0".repeat(64), { from: ama }), "Add the hash of the parcel record");
  });

  it("keeps only the id, boundary, owner, status and the hash of the off-chain record", async () => {
    const rec = record("GA-BRK-0015");
    const { lats, lngs } = square(0);
    const tx = await sys.titles.submitApplication("GA-BRK-0015", lats, lngs, recordHash(rec), { from: ama });
    assert.equal(tx.logs.find((l) => l.event === "ApplicationSubmitted").args.recordHash, recordHash(rec));
    const b = await sys.titles.getBoundary(1);
    assert.deepEqual(b.lats.map(String), lats.map(String));
    const p = await sys.titles.getParcel(1);
    assert.equal(p.recordHash, recordHash(rec));
    assert.equal(p.parcelId, "GA-BRK-0015");
    for (const gone of ["holder", "planNumber", "gpsAddress", "acresX100", "interest", "region", "location"]) {
      assert.equal(p[gone], undefined, `${gone} should not be on chain`);
    }
    // Anyone holding the record can check it; a changed record no longer matches.
    assert.notEqual(recordHash({ ...rec, holder: "Someone else" }), p.recordHash);
  });
});
