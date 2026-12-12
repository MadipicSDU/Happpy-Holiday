using HappyHoliday.Data;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using Npgsql;

namespace HappyHoliday.Tests;

[TestClass]
public sealed class ConnectionStringNormalizerTests
{
    [TestMethod]
    public void StandardNpgsqlConnectionStringPassesThroughUnchanged()
    {
        const string npgsql = "Host=localhost;Port=5432;Database=HappyHoliday;Username=postgres;Password=secret";
        Assert.AreEqual(npgsql, ConnectionStringNormalizer.Normalize(npgsql));
    }

    [TestMethod]
    public void RenderInternalPostgresUriNormalizesToNpgsqlBuilder()
    {
        var result = ConnectionStringNormalizer.Normalize("postgres://hh_user:secret123@dpg-abc-a/happyholiday");
        var parsed = new NpgsqlConnectionStringBuilder(result);

        Assert.AreEqual("dpg-abc-a", parsed.Host);
        Assert.AreEqual(5432, parsed.Port);
        Assert.AreEqual("happyholiday", parsed.Database);
        Assert.AreEqual("hh_user", parsed.Username);
        Assert.AreEqual("secret123", parsed.Password);
        Assert.AreEqual(SslMode.Prefer, parsed.SslMode);
    }

    [TestMethod]
    public void ExternalPostgresqlUriDecodesCredentialsAppliesPortAndSslMode()
    {
        var result = ConnectionStringNormalizer.Normalize(
            "postgresql://user%40name:p%40ss%3A1@example.render.com:5433/mydb?sslmode=require");
        var parsed = new NpgsqlConnectionStringBuilder(result);

        Assert.AreEqual("example.render.com", parsed.Host);
        Assert.AreEqual(5433, parsed.Port);
        Assert.AreEqual("mydb", parsed.Database);
        Assert.AreEqual("user@name", parsed.Username);
        Assert.AreEqual("p@ss:1", parsed.Password);
        Assert.AreEqual(SslMode.Require, parsed.SslMode);
    }

    [TestMethod]
    public void FallsBackToDatabaseUrlOrReturnsEmptyWhenUnconfigured()
    {
        var fromEnv = ConnectionStringNormalizer.Normalize(null, "postgres://u:p@db-host/appdb");
        var parsed = new NpgsqlConnectionStringBuilder(fromEnv);
        Assert.AreEqual("db-host", parsed.Host);
        Assert.AreEqual("appdb", parsed.Database);

        Assert.AreEqual(string.Empty, ConnectionStringNormalizer.Normalize(null, null));
        Assert.AreEqual(string.Empty, ConnectionStringNormalizer.Normalize("   ", ""));
    }
}
