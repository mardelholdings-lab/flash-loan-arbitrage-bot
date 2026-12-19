// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IERC20L {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

interface IFlashLoanReceiver {
    function executeOperation(address token, uint256 amount, uint256 fee) external returns (bool);
}

/// @title MockFlashLender
/// @notice Aave-style flash loan pool for local testing: lends any amount it
///         holds for the length of one transaction, for a fee in basis points.
///         The borrower must approve repayment of amount + fee; if the
///         receiver's logic reverts, the whole loan never happened.
/// @dev Test/demo contract only.
contract MockFlashLender {
    uint256 public immutable feeBps; // e.g. 50 = 0.50%

    event FlashLoan(address indexed receiver, address indexed token, uint256 amount, uint256 fee);

    constructor(uint256 _feeBps) {
        require(_feeBps <= 1000, "Fee too high");
        feeBps = _feeBps;
    }

    function flashLoan(address token, uint256 amount, address receiver) external {
        IERC20L t = IERC20L(token);
        require(t.balanceOf(address(this)) >= amount, "Insufficient liquidity");
        uint256 fee = (amount * feeBps) / 10000;
        require(t.transfer(receiver, amount), "Loan transfer failed");
        require(IFlashLoanReceiver(receiver).executeOperation(token, amount, fee), "Receiver rejected loan");
        require(t.transferFrom(receiver, address(this), amount + fee), "Repayment failed");
        emit FlashLoan(receiver, token, amount, fee);
    }
}
