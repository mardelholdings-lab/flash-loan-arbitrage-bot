// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IERC20D {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// @title MockDEX
/// @notice A fixed-price mock exchange for local testing. `price` is how many
///         units of tokenB (the money token) one unit of tokenA costs.
///         Two MockDEXes with different prices create an arbitrage spread.
/// @dev Test/demo contract only — a real DEX prices from reserves (AMM curve).
contract MockDEX {
    IERC20D public immutable tokenA;
    IERC20D public immutable tokenB;
    uint256 public price; // tokenB per tokenA, whole units (both tokens 18dp)

    event BoughtA(address indexed buyer, uint256 amountBIn, uint256 amountAOut);
    event SoldA(address indexed seller, uint256 amountAIn, uint256 amountBOut);

    constructor(address _tokenA, address _tokenB, uint256 _price) {
        require(_price > 0, "Price is 0");
        tokenA = IERC20D(_tokenA);
        tokenB = IERC20D(_tokenB);
        price = _price;
    }

    function setPrice(uint256 _price) external {
        require(_price > 0, "Price is 0");
        price = _price;
    }

    /// @notice Pay tokenB, receive tokenA at this DEX's price.
    function buyA(uint256 amountBIn) external returns (uint256 amountAOut) {
        amountAOut = amountBIn / price;
        require(amountAOut > 0, "Amount too small");
        require(tokenB.transferFrom(msg.sender, address(this), amountBIn), "B in failed");
        require(tokenA.transfer(msg.sender, amountAOut), "A out failed");
        emit BoughtA(msg.sender, amountBIn, amountAOut);
    }

    /// @notice Sell tokenA, receive tokenB at this DEX's price.
    function sellA(uint256 amountAIn) external returns (uint256 amountBOut) {
        amountBOut = amountAIn * price;
        require(tokenA.transferFrom(msg.sender, address(this), amountAIn), "A in failed");
        require(tokenB.transfer(msg.sender, amountBOut), "B out failed");
        emit SoldA(msg.sender, amountAIn, amountBOut);
    }
}
