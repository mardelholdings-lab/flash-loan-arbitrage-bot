// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IERC20A {
    function transfer(address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

interface IMockDEX {
    function buyA(uint256 amountBIn) external returns (uint256);
    function sellA(uint256 amountAIn) external returns (uint256);
}

interface IMockFlashLender {
    function flashLoan(address token, uint256 amount, address receiver) external;
}

/// @title FlashLoanArbitrage
/// @notice Borrows the money token with a flash loan, buys tokenA on the cheap
///         DEX, sells it on the expensive DEX, repays loan + fee, and keeps
///         the spread. If the trade cannot beat loan + fee + minProfit, the
///         whole transaction reverts — the loan is never owed.
/// @dev Original implementation for portfolio/testing. The two DEX addresses
///      for a run are stored before the loan call (single-threaded by the
///      lender callback). Owner-only execution and withdrawals.
contract FlashLoanArbitrage {
    address public immutable owner;
    address public immutable lender;

    address private _dexCheap;
    address private _dexExpensive;
    uint256 public minProfit;

    event ArbitrageExecuted(address indexed token, uint256 amount, uint256 fee, uint256 profit);
    event Withdrawn(address indexed token, uint256 amount);

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner");
        _;
    }

    constructor(address _lender, uint256 _minProfit) {
        require(_lender != address(0), "Lender is zero address");
        owner = msg.sender;
        lender = _lender;
        minProfit = _minProfit;
    }

    function setMinProfit(uint256 _minProfit) external onlyOwner {
        minProfit = _minProfit;
    }

    /// @notice Run one arbitrage: borrow `amount` of `tokenB`, buy A cheap, sell A expensive.
    function executeArbitrage(address tokenB, uint256 amount, address dexCheap, address dexExpensive) external onlyOwner {
        require(amount > 0, "Amount is 0");
        _dexCheap = dexCheap;
        _dexExpensive = dexExpensive;
        IMockFlashLender(lender).flashLoan(tokenB, amount, address(this));
        _dexCheap = address(0);
        _dexExpensive = address(0);
    }

    /// @notice Flash lender callback. Buys, sells, stages repayment, keeps profit.
    function executeOperation(address token, uint256 amount, uint256 fee) external returns (bool) {
        require(msg.sender == lender, "Only lender can call back");
        require(_dexCheap != address(0) && _dexExpensive != address(0), "No trade configured");

        IERC20A money = IERC20A(token);
        // 1. Buy tokenA on the cheap DEX with the borrowed money.
        money.approve(_dexCheap, amount);
        uint256 amountA = IMockDEX(_dexCheap).buyA(amount);
        require(amountA > 0, "Bought nothing");
        // 2. Sell all of tokenA on the expensive DEX.
        //    The A token is the cheap DEX's tokenA — read it from the trade:
        //    approvals are handled through the DEX interfaces in the mocks.
        address tokenA = _tokenAOf(_dexCheap);
        IERC20A(tokenA).approve(_dexExpensive, amountA);
        uint256 amountOut = IMockDEX(_dexExpensive).sellA(amountA);
        // 3. Must clear loan + fee + minimum profit, or revert everything.
        uint256 owed = amount + fee;
        require(amountOut >= owed + minProfit, "Unprofitable: spread does not cover fee");
        // 4. Stage repayment; lender pulls amount + fee. Profit stays here.
        money.approve(lender, owed);
        emit ArbitrageExecuted(token, amount, fee, amountOut - owed);
        return true;
    }

    function _tokenAOf(address dex) internal view returns (address) {
        // MockDEX exposes tokenA() as a public getter.
        (bool ok, bytes memory data) = dex.staticcall(abi.encodeWithSignature("tokenA()"));
        require(ok && data.length == 32, "DEX tokenA read failed");
        return abi.decode(data, (address));
    }

    /// @notice Owner sweeps profits (or any token) out of the contract.
    function withdraw(address token, uint256 amount) external onlyOwner {
        require(IERC20A(token).transfer(owner, amount), "Withdraw failed");
        emit Withdrawn(token, amount);
    }
}
