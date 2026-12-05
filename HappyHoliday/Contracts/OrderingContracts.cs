using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace HappyHoliday.Contracts;

public sealed class CreateOrderDto
{
    public Guid PremiseId { get; init; }
    public int? ExpectedPolicyVersion { get; init; }
    [StringLength(64, MinimumLength = 64)] public string? ExpectedQuoteVersion { get; init; }
    public DateTimeOffset? StartsAt { get; init; }
    public DateTimeOffset? EndsAt { get; init; }
    // Compatibility with the existing client. Explicit periods allow fractional hours.
    public DateTimeOffset? EventDate { get; init; }
    [Range(1, 8760)] public int DurationHours { get; init; } = 4;
    [Range(1, 100000)] public int Guests { get; init; }
    [MaxLength(100)] public List<Guid>? ServiceIds { get; init; }
    [MaxLength(100)] public List<ServiceSelection>? Services { get; init; }
}

public sealed record ServiceSelection(Guid ServiceId, [Range(1, 100000)] int Quantity);
public sealed record PriceLine(Guid Id, string Name, string Category, decimal UnitPrice, decimal Quantity, decimal Amount);
public sealed record OrderQuote(Guid PremiseId, string PremiseName, string Address, DateTime StartsAt,
    DateTime EndsAt, decimal DurationHours, PriceLine Rental, IReadOnlyList<PriceLine> Services, decimal TotalAmount,
    string Currency = "KZT", bool LegacyEstimate = false, decimal RentalDiscount = 0, decimal PromotionPercent = 0,
    CancellationTerms? CancellationTerms = null, string? QuoteVersion = null);
public sealed record CancellationTerms(int Version, int CutoffHours, decimal EarlyPercent, decimal LatePercent);

public sealed record PayInvoiceDto(Guid IdempotencyKey, string Outcome = "success", Guid? InvoiceId = null);
public sealed class AvailabilityDto
{
    public Guid PremiseId { get; init; }
    public DateTimeOffset StartsAt { get; init; }
    public DateTimeOffset EndsAt { get; init; }
    [Range(1, 100000)] public int Guests { get; init; }
    public string? OrderId { get; init; }
}
public sealed record OrderResponse(string Id, Guid ClientId, string? Client, Guid? ManagerId, Guid PremiseId,
    string Venue, string Address, string EventDate, DateTime StartsAt, DateTime EndsAt, string Status,
    string StatusLabel, string Amount, decimal TotalAmount, int Guests, OrderQuote Pricing, OrderCancellation? Cancellation = null,
    int Revision = 1, DateTime? ChangeDeadline = null, Guid? PendingChangeId = null, decimal PaidAmount = 0,
    DateTime? PaymentConfirmedAt = null, string ExecutionState = "not-planned", DateTime? CreatedAt = null,
    DateTime? CompletedAt = null, DateTime? ArchivedAt = null, StaffProgress? Staff = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ChangeOutcome? LatestChange = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] CancellationSettlement? Settlement = null);
public sealed record ChangeOutcome(Guid Id, string Status);
public sealed record StaffProgress(int Total, int Sent, int Acknowledged, int InProgress, int Completed, int Declined);
public sealed record OrderCancellation(Guid UserId, string Name, string Role, DateTime At);
// Money still owed after a cancellation: "refund-pending" (we owe the client), "payment-due" (client owes a fee) or "settled".
public sealed record CancellationSettlement(string Status, decimal RefundAmount, decimal AmountDue, DateTime? SettledAt)
{
    public static CancellationSettlement From(decimal refund, decimal due, DateTime? settledAt) =>
        new(settledAt.HasValue ? "settled" : refund > 0 ? "refund-pending" : "payment-due", refund, due, settledAt);
}
public sealed record UpdateStatusDto([Required] string Status);

public sealed class UpdateProfileDto
{
    [Required, StringLength(100, MinimumLength = 2)] public string DisplayName { get; init; } = string.Empty;
    [Required, EmailAddress, StringLength(254)] public string Email { get; init; } = string.Empty;
    [Phone, StringLength(20)] public string? Phone { get; init; }
}

public sealed class UpdateUserDto
{
    [Required, StringLength(100, MinimumLength = 2)] public string Name { get; init; } = string.Empty;
    [Required, EmailAddress, StringLength(254)] public string Email { get; init; } = string.Empty;
    [Required] public string Role { get; init; } = string.Empty;
    [Range(1, 1000)] public int? ClientLimit { get; init; }
}
