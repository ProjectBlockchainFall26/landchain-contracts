// The off-chain parcel record and the hash TitleRegistry keeps of it (E10).
//
// recordHash = keccak256(UTF-8 bytes of the canonical JSON of the record), where canonical JSON means: keys
// sorted at every level, no spaces, integers and strings only. The backend computes the same thing in
// landchain/registry/records.py (json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False)).
// Keep the two in step: a different byte means a different hash, and the record would no longer verify.
//
// Record fields (version 1):
//   version, parcel_id, interest (name), holder, region, location, plan_number, gps_address, acres_x100,
//   docs [{doc_type, sha256}], salt (random 16 bytes as 0x-hex, so equal details never give equal hashes
//   and the hash can't be guessed from public details)
const Web3Utils = require("web3-utils");

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  }
  if (typeof value === "number" && !Number.isInteger(value)) throw new Error(`Record values must be integers: ${value}`);
  return JSON.stringify(value);
}

const recordHash = (record) => Web3Utils.keccak256(Buffer.from(canonical(record), "utf8"));

module.exports = { canonical, recordHash };
