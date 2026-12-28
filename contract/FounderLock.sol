// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {VestingWallet} from "@openzeppelin/contracts/finance/VestingWallet.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title ISKBets founder lock
/// @notice 1-year lockup, then 3-year linear vesting. Nothing can be taken out during the first year.
/// After that the coins are released evenly, second by second, until everything is released after four years.
/// Nobody can shorten, stop or change the schedule. Coins sent here later follow the same schedule.
contract FounderLock is VestingWallet {
    uint64 public constant LOCKUP = 365 days;
    uint64 public constant VESTING = 3 * 365 days;

    error NotPossible();

    /// @param founder The address that receives the released coins. It can hand over that right to another address.
    constructor(address founder) VestingWallet(founder, uint64(block.timestamp) + LOCKUP, VESTING) {}

    /// @notice How much of a coin is still locked right now.
    function stillLocked(address token) external view returns (uint256) {
        return _balance(token) - releasable(token);
    }

    function _balance(address token) private view returns (uint256) {
        (bool ok, bytes memory data) = token.staticcall(abi.encodeWithSignature("balanceOf(address)", address(this)));
        require(ok && data.length >= 32);
        return abi.decode(data, (uint256));
    }

    /// @dev Without an owner the coins would be stuck forever.
    function renounceOwnership() public pure override(Ownable) {
        revert NotPossible();
    }
}
