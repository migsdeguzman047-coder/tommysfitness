const express    = require("express");
const sql        = require("mssql");
const cors       = require("cors");
const bodyParser = require("body-parser");
const path       = require("path");

const app = express();

app.use(cors());
app.use(bodyParser.json());
app.use(express.static("public"));

app.use((req, res, next) => {
    console.log(`${req.method} ${req.path}`);
    next();
});

const config = {
    user: "sa",
    password: "12345",
    server: "localhost",
    database: "GymManagement",
    options: {
        encrypt: false,
        trustServerCertificate: true
    },
    port: 1433
};

let pool;

async function initializePool() {
    try {
        pool = await sql.connect(config);
        console.log("✅ Connected to SQL Server");
    } catch (err) {
        console.log("❌ Connection Error:", err.message);
        setTimeout(initializePool, 5000);
    }
}

initializePool();

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "client.html"));
});

async function generateMemberID(pool) {

    const result = await pool.request()
        .query(`
            SELECT TOP 1
                CAST(SUBSTRING(MemberID, 2, LEN(MemberID)-1) AS INT) AS NumPart
            FROM Members
            ORDER BY CAST(SUBSTRING(MemberID, 2, LEN(MemberID)-1) AS INT) DESC
        `);

    if (result.recordset.length === 0) {
        return "M1001";
    }

    const nextNum = result.recordset[0].NumPart + 1;
    return "M" + nextNum;
}

app.post("/register", async (req, res) => {

    console.log(" Received request:", req.body);

    try {

        const { Name, ContactNo, MembershipPlan } = req.body;

        const pool = await sql.connect(config);

        const MemberID = await generateMemberID(pool);

        console.log("Registering:", { MemberID, Name, ContactNo, MembershipPlan });

        await pool.request()
            .input("MemberID",       sql.VarChar, MemberID)
            .input("Name",           sql.VarChar, Name)
            .input("ContactNo",      sql.VarChar, ContactNo)
            .input("MembershipPlan", sql.VarChar, MembershipPlan)
            .query(`
                INSERT INTO Members
                (
                    MemberID,
                    Name,
                    ContactNo,
                    MembershipPlan,
                    RegistrationDate,
                    Status
                )
                VALUES
                (
                    @MemberID,
                    @Name,
                    @ContactNo,
                    @MembershipPlan,
                    GETDATE(),
                    'Active'
                )
            `);

        console.log("✅ Member Registered:", MemberID);

        res.json({ MemberID: MemberID, message: "Registered Successfully" });

    } catch (err) {
        console.log("SQL ERROR:", err);
        res.status(500).json({ message: err.message });
    }

});

app.get("/member/:id", async (req, res) => {

    try {

        const pool = await sql.connect(config);

        const result = await pool.request()
            .input("MemberID", sql.VarChar, req.params.id)
            .query("SELECT * FROM Members WHERE MemberID = @MemberID");

        if (result.recordset.length === 0) {
            return res.status(404).send("Member not found");
        }

        res.json(result.recordset[0]);

    } catch (err) {
        console.log("Error fetching member:", err.message);
        res.status(500).send("Error fetching member");
    }

});

app.get("/members", async (req, res) => {
    try {
        if (!pool) return res.status(500).send("Database connection not ready");

        const result = await pool.request()
            .query("SELECT * FROM Members");

        res.json(result.recordset);

    } catch (err) {
        console.log("Error Fetching Members:", err.message);
        res.status(500).send("Error Fetching Members");
    }
});

app.delete("/delete-member/:id", async (req, res) => {
    try {
        if (!pool) return res.status(500).send("Database connection not ready");

        await pool.request()
            .input("MemberID", sql.VarChar, req.params.id)
            .query("DELETE FROM Members WHERE MemberID=@MemberID");

        res.send("Member Deleted");

    } catch (err) {
        console.log("Delete Error:", err.message);
        res.status(500).send("Delete Failed");
    }
});

app.put("/update-status/:id", async (req, res) => {
    try {
        const { Status } = req.body;

        if (!pool) return res.status(500).send("Database connection not ready");

        await pool.request()
            .input("MemberID", sql.VarChar, req.params.id)
            .input("Status",   sql.VarChar, Status)
            .query(`
                UPDATE Members
                SET Status=@Status
                WHERE MemberID=@MemberID
            `);

        res.send("Status Updated");

    } catch (err) {
        console.log(" Update Error:", err.message);
        res.status(500).send("Update Failed");
    }
});

app.post("/payment", async (req, res) => {

    try {

        const { MemberID, Amount } = req.body;

        const pool = await sql.connect(config);

        await pool.request()
            .input("MemberID", sql.VarChar,  MemberID)
            .input("Amount",   sql.Decimal,  Amount)
            .query(`
                INSERT INTO Payments
                (
                    MemberID,
                    Amount,
                    PaymentDate,
                    Status
                )
                VALUES
                (
                    @MemberID,
                    @Amount,
                    GETDATE(),
                    'Paid'
                )
            `);

        console.log("✅ Payment Recorded for:", MemberID);
        res.send("Payment Successful");

    } catch (err) {
        console.log(" Payment Error:", err);
        res.status(500).send("Payment Failed");
    }

});

app.use((err, req, res, next) => {
    console.log("GLOBAL ERROR HANDLER");
    console.log("Error:", err.message);
    console.log("Stack:", err.stack);
    res.status(500).send("Error: " + err.message);
});

app.listen(3000, () => {
    console.log("🚀 Server running on http://localhost:3000");
});