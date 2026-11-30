/**
 * Real stake-account records, captured read-only from mainnet on 2026-11-30 (epoch 1101). Test data for
 * the native-staking rule set, builder and simulation judgement. Nothing here was signed or sent:
 *
 *   active    — two real stake accounts delegated to Jupiter's validator and earning;
 *   inactive  — a public stake account unstaked in the previous epoch: cooled down, withdrawable;
 *   created   — a 1.5 SOL stake as the chain would leave it, from a SIMULATED run of our own transaction.
 *
 * `data` is the account's own 200 bytes, base64.
 */
export interface RealStakeAccount { address: string; wallet: string; lamports: string; data: string }

export const REAL_STAKE_CAPTURE = {
  "capturedAtEpoch": 1101,
  "rentExemptLamports": "1666240",
  "minimumDelegationLamports": "1000000000",
  "active": [
    {
      "address": "2Qx9KxbLSfRWHyNu8XDHAc6tBZj1ZQ9TrCpX9sdQemEK",
      "wallet": "GdxxRejTS1VWftHBxecT6nGpNzqfDKHBYk6ddfurCu9L",
      "lamports": "5611876316",
      "data": "AgAAAIDVIgAAAAAA6Fd7cxPm/3bvmZYyrbKTL6NajCJTVgz+rtc0pQOJovvoV3tzE+b/du+ZljKtspMvo1qMIlNWDP6u1zSlA4mi+wAAAAAAAAAAAAAAAAAAAADoV3tzE+b/du+ZljKtspMvo1qMIlNWDP6u1zSlA4mi+6wfg/25zlUN6V1VjNx5VGHM9DdKxojsE6mEACIKeNoG/wdGTgEAAADkAwAAAAAAAP//////////AAAAAAAA0D+dJDcdmy4AAAAAAAA="
    },
    {
      "address": "3G8hxG2QjB63RqMVwjbbrExnp1dtcZPMQx6Cp9HjUuAH",
      "wallet": "GdxxRejTS1VWftHBxecT6nGpNzqfDKHBYk6ddfurCu9L",
      "lamports": "5223799036",
      "data": "AgAAAIDVIgAAAAAA6Fd7cxPm/3bvmZYyrbKTL6NajCJTVgz+rtc0pQOJovvoV3tzE+b/du+ZljKtspMvo1qMIlNWDP6u1zSlA4mi+wAAAAAAAAAAAAAAAAAAAADoV3tzE+b/du+ZljKtspMvo1qMIlNWDP6u1zSlA4mi+6wfg/25zlUN6V1VjNx5VGHM9DdKxojsE6mEACIKeNoGbLEiNwEAAADXAwAAAAAAAP//////////AAAAAAAA0D+dJDcdmy4AAAAAAAA="
    }
  ],
  "inactive": {
    "address": "12MBv1LcFwFrRxC6Bi4mH21cfR4Rjwt4Qmp5wdWrjBx",
    "wallet": "Ek57nqzVmmcG1D8dpzWSWFKqMJ3QJhG8AXo5k2mVAG2v",
    "lamports": "1299678061",
    "data": "AgAAAIDVIgAAAAAAzDCPXdow+RICp4HdD7aB27iEDWrIcRG1SnZRMMrV3/PMMI9d2jD5EgKngd0PtoHbuIQNashxEbVKdlEwytXf8wAAAAAAAAAAAAAAAAAAAADMMI9d2jD5EgKngd0PtoHbuIQNashxEbVKdlEwytXf83zgaQ+C+2FHX+u9FgXvIMNGqRZ3BtgpzkaZQ1xMJ4Cu7a1UTQAAAACXAwAAAAAAAEwEAAAAAAAAAAAAAAAA0D/S2XlvICYAAAAAAAA="
  },
  "created": {
    "address": "HpehNr8u3vJFa61gE1kpbXzuiHbDyJmJqXs8MfbnWKkP",
    "wallet": "JUPiTERkf97eKN222JwY7bkpWuJnwqKtT44fsbJfhkr",
    "lamports": "1501666240",
    "data": "AgAAAIDVIgAAAAAABHnYd2koTqdkbTkV7hgnot+WL1h1EZjTeqYEAasFr08Eedh3aShOp2RtORXuGCei35YvWHURmNN6pgQBqwWvTwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKwfg/25zlUN6V1VjNx5VGHM9DdKxojsE6mEACIKeNoGAC9oWQAAAABNBAAAAAAAAP//////////AAAAAAAAAAA+jyBC8i4AAAAAAAA=",
    "amountLamports": "1500000000"
  },
  "voteAccountOwner": "Vote111111111111111111111111111111111111111"
} as const;
