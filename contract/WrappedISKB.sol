// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title Wrapped ISKB
/// @notice Each wISKB stands for one ISKB locked on the ISKBets Coin chain (chain ID 4752387).
/// Transfers can never be paused, taxed or blocked by anyone. Only wrapping and unwrapping can be paused.
/// The robot that wraps has a daily limit. This contract cannot check the other chain by itself: holders trust the operator.
contract WrappedISKB is ERC20, ERC20Permit, Ownable2Step {
    struct Redemption { address account; uint256 amount; }

    uint256 public constant MAX_SUPPLY = 100_000_000 ether;
    uint256 public constant MIN_REDEEM = 1_000 ether;
    bytes32 private constant REDEEM_TYPEHASH = keccak256("Redeem(address account,uint256 amount,uint256 nonce,uint256 deadline)");

    address public robot;
    bool public paused;
    uint256 public dailyLimit = 500_000 ether;
    mapping(uint256 day => uint256) public mintedOn;
    /// @notice How much has been minted for each deposit on the ISKB chain, and how much it is worth in total.
    mapping(bytes32 deposit => uint256) public mintedFor;
    mapping(bytes32 deposit => uint256) public totalFor;
    Redemption[] public redemptions;

    event Wrapped(bytes32 indexed deposit, address indexed to, uint256 amount);
    event Redeemed(uint256 indexed id, address indexed account, uint256 amount);
    event RobotChanged(address robot);
    event DailyLimitChanged(uint256 limit);
    event PausedChanged(bool paused);

    error NotAllowed();
    error IsPaused();
    error OverDailyLimit();
    error OverDeposit();
    error OverMaxSupply();
    error TooSmall();
    error BadSignature();

    constructor(address robot_) ERC20("Wrapped ISKB", "wISKB") ERC20Permit("Wrapped ISKB") Ownable(msg.sender) {
        robot = robot_;
        emit RobotChanged(robot_);
    }

    modifier active() {
        if (paused) revert IsPaused();
        _;
    }

    /// @notice Mints for one deposit. A deposit can be minted in parts, but never for more than its total.
    function wrap(bytes32 deposit, address to, uint256 amount, uint256 total) external active {
        if (msg.sender != robot) revert NotAllowed();
        if (totalFor[deposit] == 0) totalFor[deposit] = total;
        if (totalFor[deposit] != total || mintedFor[deposit] + amount > total) revert OverDeposit();
        uint256 day = block.timestamp / 1 days;
        if (mintedOn[day] + amount > dailyLimit) revert OverDailyLimit();
        if (totalSupply() + amount > MAX_SUPPLY) revert OverMaxSupply();
        mintedOn[day] += amount;
        mintedFor[deposit] += amount;
        _mint(to, amount);
        emit Wrapped(deposit, to, amount);
    }

    /// @notice Burns wISKB. The same address then gets ISKB on the ISKBets Coin chain.
    function redeem(uint256 amount) external {
        _redeem(msg.sender, amount);
    }

    /// @notice The same, but signed by the holder and sent by someone else, so the holder needs no ETH.
    function redeemFor(address account, uint256 amount, uint256 deadline, bytes calldata signature) external {
        if (block.timestamp > deadline) revert BadSignature();
        bytes32 hash = _hashTypedDataV4(keccak256(abi.encode(REDEEM_TYPEHASH, account, amount, _useNonce(account), deadline)));
        if (ECDSA.recover(hash, signature) != account) revert BadSignature();
        _redeem(account, amount);
    }

    function _redeem(address account, uint256 amount) private active {
        if (amount < MIN_REDEEM) revert TooSmall();
        _burn(account, amount);
        emit Redeemed(redemptions.length, account, amount);
        redemptions.push(Redemption(account, amount));
    }

    function redemptionCount() external view returns (uint256) {
        return redemptions.length;
    }

    /// @notice How much can still be minted today (UTC).
    function leftToday() external view returns (uint256) {
        uint256 used = mintedOn[block.timestamp / 1 days];
        return used >= dailyLimit ? 0 : dailyLimit - used;
    }

    function setRobot(address robot_) external onlyOwner {
        robot = robot_;
        emit RobotChanged(robot_);
    }

    function setDailyLimit(uint256 limit) external onlyOwner {
        dailyLimit = limit;
        emit DailyLimitChanged(limit);
    }

    function setPaused(bool paused_) external onlyOwner {
        paused = paused_;
        emit PausedChanged(paused_);
    }
}
