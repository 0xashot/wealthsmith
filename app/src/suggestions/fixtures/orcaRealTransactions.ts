/**
 * orcaRealTransactions — two mainnet transactions on Orca's Whirlpool program, as recorded on chain 2026-12-15, for
 * the golden checks in orcaExecution.fixtures: our hand-built instructions must be byte-for-byte the program's own.
 * The main SOL/USDC pool (Czfq3x…), one Token-2022 position (3GcHn1L8…, range −35564…−24576), the same wallet in both.
 * Both are legacy transactions that wrap SOL through a temporary seed account — the one place ours differ (we use the
 * wallet's own wrapped-SOL account), which the checks allow for by name.
 *
 * ANONYMIZED 2026-12-15 (house rule: no third-party wallet addresses in the repository). The transactions were
 * signed by someone else's wallet. In both, that wallet and every account derived from it were replaced with a
 * SYNTHETIC wallet — the public key of Keypair.fromSeed(sha256("wealthsmith/orca-golden/synthetic-wallet/v1")),
 * nobody's — and the correctly re-derived accounts: its associated token accounts (the position NFT's under Token-2022, USDC's under
 * the classic program), the temporary wrapped-SOL account (createAccountWithSeed: same seed string, synthetic base —
 * including the base inside that instruction's data). Every signature is 64 zero bytes, and the original signatures
 * and slots were removed. Everything else — every instruction's data, every non-wallet account (pool, vaults, tick
 * arrays, the position, its mint, Orca's metadata authority, programs, sysvars, mints) and the recent blockhash — is
 * exactly as recorded on chain. These transactions are NOT submittable (no valid signatures; the blockhash is long
 * expired) and are only ever decoded.
 * Note: the position and its mint are on-chain program accounts and stay; the mint was a one-time key the original
 * owner generated, so looking the position up on chain still leads to its history — this file no longer names them.
 */

/** 100% withdraw + close: update_fees_and_rewards, collect_fees_v2, decrease_liquidity_v2, close_position_with_token_extensions. Anonymized (see above). */
export const ORCA_REAL_WITHDRAW_CLOSE = {
  base64: "AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAoV0+y0rQNGaZSDatcCv2f+Ad7aSxrrc9WZ0FIjsurPi0kWX5VyxalqpQLdURBUomptJY73wdbWwa7hKRkU3FECMveYV0TdgAqk2q6noMCeDpIF9+6fjq1dkT50D3NSwzE8Ibb811FcssqK1KZut+wUEK6MFAbICN3aTdRIBBJDhcxXVdYlgcfg3of7ckFHafyeudpWgWXM2gGhvibkzj9wtG5gVpu5F8ZojWkXLg/+3N6q3ojiaqYyBIbz7VP7jS5Y8riDRixbdRIhVMHDZI6O5pWI7NN7adpFVu4VHrk21FOfyo6LJup2YWzYvgrMgCia1E9jAom0kFJoiCKDJv9OF7I2kNfQdY0dXYuJUM7HqbTXx5ro/7XGug29YqGYN5NbyE3yQziYO+SoWzCXuvQLyVcRCNKJrACzaN8XXUR1z3oovVd1S7lfPWP7n8DxXHoi90W82KT/pKQZdpEVM+gFKwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAjJclj04kifG7PRApFI4NgwtaE5na/xCEBI572Nvp+FnG+nrzvtutOj1l82qryXQxsbvkwtL24OR8pgIDRS9dYQVKU1qZKSEGTSTocWDaOHx8NbXdvJK7geQfqEBBBUSNBpuIV/6rgYT7aH9jRhjANdrEOdwa6ztVmKDwAAAAAAEGp9UXGSxcUSGMyUw9SvF/WNruCJuh/UTj29mKAAAAAAbd9uHXZaGT2cvhRs7reawctIXtX1s3kTqM9YV+/wCpBt324e51j94YQl285GzN2rYa/E2DuQ0n/r35KNihi/wOA2hfjpCQU+RYEhxm9adq7cdwaqEcgviqlSqPK3h5qQMGRm/lIRcy/+ytunLDm+e8jOW7xfcSayxDmzpAAAAAwvPgDLAqh+krubmkOotrNzKgtzXGKd+cbFCv2nc5dQQKFAAFAt0cAQALAwACAHADAAAA0+y0rQNGaZSDatcCv2f+Ad7aSxrrc9WZ0FIjsurPi0kUAAAAAAAAAHJvLTFhMjQ0YzRlMzI1NGY4Y2Q08B0fAAAAAAClAAAAAAAAAAbd9uHXZaGT2cvhRs7reawctIXtX1s3kTqM9YV+/wCpEQQCDwAQAQEMBgAKAA0LEQEBEwQIAwcFCJrm+g3s0UvfEw0IAAMGDw0CCQoBEREOCc91X7/ltOIPABMPCBERDgADBg8NAgoJAQcFKTp/vD5PUsRgDYBENQAAAAAAAAAAAAAAACXJ6SgAAAAAFfCqAwAAAAAAEwYAAAMEBhIIAbaHO5sZY98RAwIAAAEJFAAJA8NuAQAAAAAA",
} as const;

/** Open + add: open_position_with_token_extensions, increase_liquidity_v2. Anonymized (see above). */
export const ORCA_REAL_OPEN_ADD = {
  base64: "AgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAKFdPstK0DRmmUg2rXAr9n/gHe2ksa63PVmdBSI7Lqz4tJV1XWJYHH4N6H+3JBR2n8nrnaVoFlzNoBob4m5M4/cLQWX5VyxalqpQLdURBUomptJY73wdbWwa7hKRkU3FECMiG2/NdRXLLKitSmbrfsFBCujBQGyAjd2k3USAQSQ4XMFHdIAlt55hdU9HpXeLE/5Cd5wKoFTSE/ksTcQIA1BX5uYFabuRfGaI1pFy4P/tzeqt6I4mqmMgSG8+1T+40uWPK4g0YsW3USIVTBw2SOjuaViOzTe2naRVbuFR65NtRTn8qOiybqdmFs2L4KzIAomtRPYwKJtJBSaIgigyb/TheyNpDX0HWNHV2LiVDOx6m018ea6P+1xroNvWKhmDeTW8hN8kM4mDvkqFswl7r0C8lXEQjSiawAs2jfF11Edc96KL1XdUu5Xz1j+5/A8Vx6IvdFvNik/6SkGXaRFTPoBSsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACZqZq7dl+XwRHHWCOTGmTnXep2Zs83QkxGJ/muRCtJpjJclj04kifG7PRApFI4NgwtaE5na/xCEBI572Nvp+FnG+nrzvtutOj1l82qryXQxsbvkwtL24OR8pgIDRS9dYQVKU1qZKSEGTSTocWDaOHx8NbXdvJK7geQfqEBBBUSNBpuIV/6rgYT7aH9jRhjANdrEOdwa6ztVmKDwAAAAAAEGp9UXGSxcUSGMyUw9SvF/WNruCJuh/UTj29mKAAAAAAbd9uHXZaGT2cvhRs7reawctIXtX1s3kTqM9YV+/wCpBt324e51j94YQl285GzN2rYa/E2DuQ0n/r35KNihi/wOA2hfjpCQU+RYEhxm9adq7cdwaqEcgviqlSqPK3h5qSfL74lxx3I0lB1kPo6Xxm65esplCINO75ybAjMYDnWDBgsDAAQAcAMAAADT7LStA0ZplINq1wK/Z/4B3tpLGutz1ZnQUiOy6s+LSRQAAAAAAAAAcm8tMWEyNDQ3YjQzMThjOGUyZTXAn4QpAAAAAKUAAAAAAAAABt324ddloZPZy+FGzut5rBy0he1fWzeROoz1hX7/AKkSBAQQABEBAQ0GAAoADgsSAQEUCgAAAwEGCBMLDQwR1C9fXHJmg/oUdf//AKD//wAUDwgSEg8AAwYQDgQKCQIHBSmFHVnfRe6wCg2ARDUAAAAAAAAAAAAAAADQgWUpAAAAAI67uwMAAAAAABIDBAAAAQk=",
} as const;
